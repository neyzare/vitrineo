# Inscription en 6 étapes et rédaction par l'IA (étape 10)

Un nouvel utilisateur crée son compte, puis l'assistant `/inscription/*` (maquettes Onb1Metier à
Onb6Succes) l'amène jusqu'à un site en ligne sur son sous-domaine gratuit, avec des textes
rédigés par Claude pour son métier.

```
Métier ──▶ Activité (+ mentions légales) ──▶ Style ──▶ Domaine ──▶ Formule ──▶ Succès
   │             │                                                     │
   │             └─ POST …/generation ─▶ file `ai` ─▶ worker ─▶ Claude  │
   │                     ▲ polling GET …/generation (aperçu)            │
   └─ POST /onboarding : site ONBOARDING                                └─ POST …/launch
```

## Données

- **`Site` en `ONBOARDING`** : créé à l'étape Métier (un seul par utilisateur, verrou consultatif
  PostgreSQL), avec un slug provisoire `tmp-<uuid>` jamais relié à un domaine. Il n'apparaît pas
  dans le tableau de bord (`AuthStore.sites` écarte les sites en création).
- **`Site.onboarding`** : réponses par clé (`trade`, `activity`, `legal`, `style`, `domain`,
  `plan`), chacune validée par son schéma Zod (`libs/shared/site-schema/src/lib/onboarding.ts`)
  à l'écriture et à la lecture. Les mentions légales sont une clé à part : l'IA n'en a pas besoin
  et peut rédiger pendant que l'artisan les saisit.
- **`Site.onboardingStep`** : étape atteinte (1 à 6), recalculée par `reachedStep(answers)`. Les
  guards du dashboard renvoient vers cette étape : la reprise marche depuis n'importe quel appareil.
- **`AiGeneration`** : une ligne par rédaction (entrée, copie validée, modèle, appels, tokens,
  coût estimé, erreur). Index unique partiel : une seule génération `QUEUED`/`RUNNING` par site.
- **`Site.font` / `SiteContent.font`** : typographie (`MODERN`, `ELEGANT`, `ROUNDED`), versionnée
  et recopiée à la publication comme la couleur et le modèle.

## Catalogue des métiers

`TRADES` (`libs/shared/site-schema/src/lib/trades.ts`) : libellé, catégorie, icône, sections par
défaut (urgences, galerie, zone d'intervention selon le métier), mode de contact (devis,
rendez-vous, contact) et services proposés. « Autre métier » accepte une description libre.
Les consignes de rédaction par métier restent côté serveur (`apps/worker/src/ai/prompts.ts`).

45 métiers (étape 24), plus « Autre métier », répartis en 7 catégories ; l'étape « Métier » les filtre par catégorie et
par recherche. Ajouter un métier : son entrée dans `TRADES`, ses consignes dans
`TRADE_BRIEFS` (le typage les exige), son icône dans `libs/ui` (un test le vérifie) et ses 8
photos d'ambiance (manifeste et `STOCK_IMAGES`, voir plus bas). Professions réglementées
(santé, expertise comptable) : consignes sobres, sans promesse ni superlatif.

## Rédaction par l'IA

1. L'API crée l'`AiGeneration` (entrée : métier et activité, **jamais** SIRET, dirigeant,
   adresse ni téléphone) et enfile `generate-copy` (`jobId` = génération, 2 tentatives BullMQ).
2. Le worker appelle Claude (SDK officiel) avec une sortie structurée dérivée de
   `aiCopyOutputSchema` : textes de base, À propos, atouts, déroulé (selon le métier), FAQ,
   points forts, titres de section et composition. Le prompt système a deux parties
   (`apps/worker/src/ai/prompts.ts`) : `stablePrompt` (règles, guide des sections, exemples),
   identique pour tous les sites et **mise en cache** par l'API, puis `tradePrompt` (fiche du
   métier, ton, blocs attendus). La réponse est validée par `checkCopy` :
   - **bloquant** : schéma Zod (longueurs), services identiques à ceux saisis, blocs du métier
     présents, aucune coordonnée, aucun label, chiffre ni ancienneté absent de la saisie
     (`copy-quality.ts`) ;
   - **qualité** : composition incohérente, formules creuses, superlatifs, répétitions, SEO.
   Dans les deux cas le modèle est relancé avec les erreurs, **2 fois au plus** (`MAX_CALLS` =
   3 appels). Au dernier appel, une copie sans erreur bloquante est gardée (sans composition si
   c'est elle qui est incohérente).
   **Relecture** (facultative, `AI_MODEL_SITE_REVIEW`) : si la première réponse est publiable, un
   second appel la relit (faits non déclarés, en-tête, spécificité, composition) et ses remarques
   donnent lieu à une seule reprise. Toujours 3 appels au plus en tout. Relecture ou reprise en
   échec : la première copie est gardée.
3. Tokens (cache compris), coût et modèle qui a répondu sont cumulés dans l'`AiGeneration` à
   chaque appel et journalisés. Le coût suit la grille par modèle de `pricing.ts` (lecture et
   écriture de cache comprises) ; `AI_PRICE_*_USD_PER_MTOK` n'est que le repli d'un modèle
   absent de la grille. Le worker n'écrit rien d'autre.
4. L'API construit le contenu du site de façon déterministe (`buildOnboardingContent`) : la
   copie IA ne fournit que des textes ; coordonnées et mentions légales viennent de la saisie.
   Échec, clé absente ou copie périmée (réponses modifiées depuis) : textes par défaut du métier.

Saisies libres (« ce qui vous distingue », métier « autre ») : transmises dans un bloc
`<donnees>` délimité, le prompt système précise qu'il s'agit de données, jamais d'instructions,
et interdit d'inventer labels, prix, années d'expérience ou avis (publicité trompeuse).

**Modèles** : `ANTHROPIC_MODEL` par défaut, ou un modèle par tâche (`AI_MODEL_SITE`,
`AI_MODEL_CITY_PAGES`, `AI_MODEL_REPORT`, `AI_MODEL_REVIEW_REPLY`). Exception :
`AI_MODEL_SITE_REVIEW` vide désactive la relecture. `AI_FALLBACK_MODEL` est
essayé une fois quand le modèle de la tâche est en panne (surcharge 529, erreur 5xx, délai
dépassé, réseau), avant de rendre la main aux tentatives BullMQ. `AI_EFFORT` règle la
profondeur de réflexion ; elle compte dans la limite de tokens de chaque appel (120 s au plus).

**Coûts bornés** : `AI_GENERATIONS_PER_SITE` rédactions par site (5), coupe-circuit
`AI_DAILY_GENERATION_LIMIT` par jour (500), un seul site en création par utilisateur, une
génération à la fois. Une génération sans nouvelles depuis 3 minutes passe en échec à la lecture.

## Composition du site (étape 20)

En plus des textes, l'IA propose la **composition** du site (`compositionSchema`,
`libs/shared/site-schema/src/lib/composition.ts`) : style, disposition de l'en-tête, sections
dans l'ordre avec leur disposition, et pages si c'est utile (3 au plus). Tout est choisi dans
des listes fermées (styles, `SECTION_VARIANTS`). La sortie structurée d'Anthropic ne fait que
décrire ces listes au modèle (énumérations, motifs et `refine` ne sont pas imposés) : `checkCopy`
revalide tout avec Zod.

- **Contrôle** (`checkCopy`) : sections disponibles pour ce métier (urgences seulement si elles
  sont proposées, zone seulement si le professionnel se déplace), chacune une fois, pages qui
  ne citent que des sections présentes, au moins une section sur l'accueil. Une incohérence est
  renvoyée au modèle comme une erreur de texte ; si elle persiste au dernier appel, les textes
  sont gardés sans composition (la génération réussit, la composition par défaut s'applique).
- **Composition par défaut** de la catégorie du métier (Bâtiment : Moderne, Beauté :
  Chaleureux avec en-tête centré, Santé : Classique…) quand la clé manque, que la génération
  échoue ou qu'une composition ancienne est incohérente : deux métiers différents n'ont pas le
  même site, même sans IA.
- **Application** (`buildOnboardingContent`) : l'en-tête en tête, les sections dans l'ordre
  choisi, celles oubliées dans l'ordre du métier, les mentions légales à la fin. Les pages sont
  gardées quelle que soit la formule (connue seulement à l'étape 5) : le rendu les ignore sans
  le droit multipage, elles apparaissent si le client passe en Pro.
- **Style** : la réponse de génération porte `recommendedStyle` ; l'étape Style le présélectionne
  (avec sa typographie) tant que le client n'a pas choisi. L'aperçu en direct montre les
  dispositions, le style conseillé et les pages prévues.
- Les générations antérieures (sans composition) restent lisibles : composition par défaut.

## Modèles de la landing (étape 21)

Catalogue `SITE_MODELS` (`libs/shared/site-schema/src/lib/models.ts`) : 6 compositions prêtes
(style, sections, ordre, dispositions, couleur, typographie), avec les métiers conseillés.

- **Landing** `/modeles/` (statique, sans JavaScript, filtre par métier en CSS) : miniatures
  capturées par `pnpm nx model-thumbnails e2e` (`apps/landing/public/modeles/`), « Voir le
  modèle » vers le site d'exemple, « Utiliser ce modèle » vers `/creer-mon-site?modele=<id>`.
- **Sites d'exemple** `modele-<id>.<SITES_BASE_DOMAIN>` : construits depuis le catalogue par
  l'API interne (`hostResponse`, aucune base), rendus comme un aperçu (noindex, `robots.txt`
  qui interdit tout, formulaire désactivé). Jamais résolus par `byHost` : aucun prospect ni
  statistique pour un site d'exemple. Le préfixe `modele-` est réservé aux sous-domaines.
- **Mémoire du choix** : le dashboard lit `?modele=` à l'arrivée (`pending-model.ts`, stockage
  local), puis l'enregistre côté serveur dès que le site existe (réponse `model`, route
  `PUT …/onboarding/model`) : la reprise sur un autre appareil le retrouve. L'étape Style le
  présente (style, couleur et typographie du modèle présélectionnés) et permet de le retirer.
- **Composition** : un modèle prime sur la composition de l'IA, adapté au métier
  (`modelComposition` : sections que ce métier n'a pas retirées, pages sans elles). L'IA ne
  rédige alors que les textes. Pas de changement de modèle après la mise en ligne.

## Photos d'ambiance (étape 22)

Banque de 8 photos par métier (45 métiers et « Autre métier », 368 photos), `STOCK_IMAGES`
(`libs/shared/site-schema/src/lib/stock-images.ts`), jamais ajoutée sans le choix du client.

- **Provenance** : photos CC0 ou domaine public (StockSnap et rawpixel, trouvées via
  Openverse), usage commercial sans attribution. Chacune a été vérifiée visuellement : sujet
  du métier, aucun visage reconnaissable, aucune marque lisible. Source, auteur et licence de
  chaque photo : `tools/stock/manifest.json`. Une photo à remplacer : lui donner un nouveau nom
  de fichier (`09.webp`), car les objets sont servis `immutable` et l'import saute ceux qui
  existent ; mettre à jour le manifeste et le catalogue, puis relancer l'import.
- **Stockage** : `pnpm stock:import` (idempotent) télécharge les originaux (960 à 1024 px de
  large chez ces sources ; 1600 px au plus), vérifie leurs dimensions contre le manifeste, convertit en WebP sans métadonnées et dépose sous `stock/<métier>/<n>.webp`, en
  lecture publique (`pnpm storage:init`). À lancer une fois par environnement.
- **Inscription** (étape Style) : « Ajouter des photos d'ambiance ? » Aucune (par défaut), 3
  ou 6 (`style.photos`). `buildOnboardingContent` place la première dans l'en-tête, les
  suivantes sur les services ; moins s'il y a moins d'emplacements.
- **Éditeur** « Mon site » : pour l'en-tête et chaque service, « Choisir dans la banque »
  (réponse de l'éditeur : `stockPhotos`), remplacer, retirer ou envoyer sa photo. Toutes
  formules.
- **Règles** : une photo de la banque n'est acceptée qu'à l'adresse exacte d'une entrée du
  catalogue (`stockMediaMatcher`), dans l'en-tête et les services seulement. La galerie
  (« Nos réalisations ») et le logo n'acceptent que les photos du client, à l'enregistrement
  (400) comme au rendu (retirées).

## Mentions légales depuis le SIRET

`GET /api/onboarding/siret/:siret` : clé de Luhn vérifiée d'abord, puis annuaire public
`recherche-entreprises.api.gouv.fr` (URL configurable, jamais fournie par le client) avec 3 s de
délai, cache Redis de 24 h et 20 recherches par utilisateur sur 10 minutes. Entreprise
introuvable, fermée, non diffusible (`[ND]`) ou annuaire en panne : saisie manuelle.

## Mise en ligne

`POST /api/sites/:siteId/onboarding/launch` (propriétaire uniquement), dans une transaction avec
le verrou du site : revalidation de toutes les réponses et du slug, contenu publié par
`SitePublisher` (mêmes règles que l'éditeur, voir `editeur.md`), domaine `SUBDOMAIN` actif
`<slug>.<SITES_BASE_DOMAIN>`, site `ACTIVE`, puis invalidation du cache (le cache négatif du
nouvel hôte compris). Idempotente ; un slug pris entre-temps donne 409 `SLUG_TAKEN`.

Sans paiement tant que Stripe n'est pas branché : `ONBOARDING_FREE_LAUNCH` (actif hors
production, **désactivé par défaut en production**). L'étape 11 insère le Checkout avant cet
appel. À l'écran Domaine (étape 12), l'artisan choisit le domaine inclus dans sa formule, garde
l'adresse gratuite seule, ou indique un domaine qu'il possède (`answers.domain.choice`, voir
`domaines.md`) ; le sous-domaine gratuit est toujours créé et sert tant que le domaine n'est pas
actif.

## Écran Succès

`GET …/onboarding/checklist` vérifie l'état réel : version publiée, hôte résolu par la même
résolution que les sites (`InternalSitesService.byHost`), mentions légales présentes, plan du
site servi (il découle du rendu). Le certificat n'est annoncé qu'en HTTPS (sous-domaines couverts
par le certificat générique de l'infrastructure) ; en local : « En local, sans HTTPS ».
