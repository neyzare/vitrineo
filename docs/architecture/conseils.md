# Conseils IA et rapport mensuel (étape 13)

Pour les formules qui incluent les conseils IA (Pro et Premium, `hasFeature(plan, 'advice')`),
Weboria envoie chaque mois un rapport et propose des actions concrètes, visibles dans l'écran
Conseils IA (maquette AppConseils) et par e-mail (maquette EmailRapport).

```
1er du mois 6 h (Paris) ─▶ schedule-monthly-reports ─▶ generate-report (un job par site)
                               agrégats anonymes ─▶ Claude (JSON validé) ou règles
                               MonthlyReport + 3 Advice ─▶ e-mail (file notifications)
Lundi 7 h (Paris) ─▶ schedule-advice-detection ─▶ detect-advice (un job par site, règles)
Bouton « Rédiger avec l'IA » ─▶ draft-review-reply ─▶ Review.replyDraft
```

## Données transmises à l'IA

`collectReportData` (`apps/worker/src/reports/report-data.ts`) ne lit que des agrégats :
statistiques du mois et du précédent (`DailyStat`), recherches Google (`SearchQueryStat`),
nombre de demandes par statut, délais de premier rappel par jour de la semaine, nombre et note
moyenne des avis, sections et services du site publié. **Jamais** de nom, téléphone, e-mail,
message ni sujet de demande, ni nom d'auteur d'avis. Les données passent dans un bloc
`<donnees>` ; le prompt système précise que ce sont des données, jamais des instructions (une
recherche Google ou un avis ne peut pas changer les consignes).

## Rapport mensuel

- Sortie structurée (`reportOutputSchema`) : titre, résumé, 1 à 3 points forts, exactement
  3 conseils (clé stable, titre, explication, effet attendu, impact, action).
- Validation stricte (`checkReport`) : aucune coordonnée, pas de section déjà présente, pas
  d'avis à traiter s'il n'y en a pas, aucune clé déjà proposée, aucune action déjà en attente.
  Les erreurs sont renvoyées au modèle : **3 appels au plus**, tokens journalisés.
- Repli **par règles** (`ruleReport`) : IA non configurée, refus, réponses invalides, ou panne
  à la dernière tentative du job (3 tentatives). Le rapport part toujours le 1er.
- Un rapport par site et par mois (`@@unique([siteId, month])`), généré sous verrou du site.
  Lancement à la main (`force`) : le rapport du mois est remplacé (ses conseils encore à faire
  aussi), l'e-mail n'est envoyé que s'il ne l'a jamais été.
- E-mail aux propriétaires (`NotificationSettings.monthlyReport`), une fois par rapport
  (`sentAt`, marqueurs Redis par destinataire).

## Conseils

`Advice.key` (unique par site) : un conseil n'est jamais reproposé. Un conseil n'est pas non
plus proposé si un autre, encore à faire, demande la même action (répondre aux avis, rappel
plus rapide, même section à ajouter). Actions (`AdviceAction`, `libs/shared/types`) et écrans :

| Action                | Bouton                       | Écran                                    |
| --------------------- | ---------------------------- | ---------------------------------------- |
| `ADD_SECTION`         | Ajouter la section           | Mon site                                 |
| `REPLY_REVIEWS`       | Rédiger avec l'IA            | Conseils IA > Avis Google                |
| `ENABLE_SMS_REMINDER` | Voir les demandes à rappeler | Prospects (Paramètres à venir)           |
| `OPEN_SCREEN`         | Voir mes prospects…          | Prospects, Visibilité ou Mon site        |

L'artisan marque un conseil « C'est fait » (appliqué), l'ignore, ou le remet à faire.

## Détection hebdomadaire

Règles déterministes, sans IA (`NotificationSettings.adHocAdvice`) :

- **recherche fréquente nouvelle** : 15 impressions au moins sur 14 jours, absente des
  6 semaines d'avant, dont les mots ne figurent pas sur le site ;
- **avis sans réponse** depuis plus de 48 h ;
- **délai de rappel qui se dégrade** : moyenne des 14 derniers jours 1,5 fois plus longue que
  les 6 semaines d'avant, et 2 h au moins (3 demandes récentes au minimum).

## Avis Google

Modèle `Review` (note, commentaire, réponse publiée, brouillon). La synchro Google Business
Profile (OAuth, accès à l'API à demander à Google) viendra dans une étape dédiée ; en attendant,
les avis viennent du seed. Le brouillon est rédigé par Claude à partir de la note, du
commentaire et du nom de l'entreprise (jamais du nom de l'auteur), une demande par avis et par
minute ; sans IA, une réponse type. L'artisan le relit, le copie et le publie sur sa fiche.

## Lancer à la main

```sh
pnpm report:run                          # rapport du mois dernier, site de démo
pnpm report:run --site <id> --month 2026-09
pnpm report:run --detect                 # détection hebdomadaire, site de démo
```

Le worker traite le job ; l'e-mail arrive dans Mailpit (http://localhost:8025).
