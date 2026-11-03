# Registre des traitements de Weboria

> **Modèle à faire relire par un juriste.** Ce registre a été rédigé à partir du
> fonctionnement réel de l'application (étape 14). Il n'a pas encore été validé : les
> mentions entre crochets sont à compléter, les bases légales et les durées à confirmer.

Responsable de traitement : [raison sociale de Weboria], [adresse], [SIREN].
Contact pour la protection des données : contact@weboria.fr.
Dernière mise à jour : 3 novembre 2026.

Weboria intervient avec deux rôles :

- **responsable de traitement** pour les données de ses clients (les professionnels qui
  utilisent Weboria) : traitements 1 à 5 ;
- **sous-traitant** (article 28 du RGPD) pour les données des prospects que ses clients
  reçoivent par leur site : traitement 6. Le client est alors responsable de traitement ;
  un accord de sous-traitance doit figurer dans les conditions générales.

## 1. Gestion des comptes et des accès

| Rubrique              | Contenu                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| Finalité              | Créer et sécuriser l'espace du client, gérer les collaborateurs invités.                                     |
| Base légale           | Exécution du contrat.                                                                                        |
| Personnes concernées  | Clients et collaborateurs invités.                                                                           |
| Données               | Nom, prénom, e-mail, téléphone, empreinte du mot de passe (argon2id), identifiant Google si connexion Google. |
| Destinataires         | Équipe Weboria habilitée ; hébergeur Hetzner (Allemagne, UE).                                                              |
| Durée de conservation | Durée du contrat. Suppression du compte : site hors ligne dès la demande, données effacées par une tâche de fond dans la foulée (reprise automatique chaque nuit en cas d'échec). |
| Sécurité              | Sessions opaques dont seule l'empreinte est stockée ; jetons d'invitation à usage unique, 7 jours.           |

## 2. Abonnement et facturation

| Rubrique              | Contenu                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| Finalité              | Encaisser l'abonnement, produire les factures.                                                  |
| Base légale           | Exécution du contrat ; obligation légale (comptabilité).                                         |
| Données               | Formule, statut, résumé de carte (marque, 4 derniers chiffres), factures.                       |
| Destinataires         | Stripe (prestataire de paiement, Irlande et États-Unis, clauses contractuelles types, Data Privacy Framework si le prestataire est certifié).                               |
| Durée de conservation | Factures : conservées chez Stripe ; client Stripe (coordonnées, moyen de paiement) supprimé avec le compte. **À valider par le juriste** : l'article L123-22 du Code de commerce impose 10 ans de conservation à Weboria, alors que sa copie est effacée. |

## 3. Site du client et noms de domaine

| Rubrique              | Contenu                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------- |
| Finalité              | Héberger et publier le site, réserver et renouveler le nom de domaine.                      |
| Base légale           | Exécution du contrat.                                                                       |
| Données               | Contenus du site, coordonnées professionnelles, photos (métadonnées EXIF et GPS retirées).  |
| Destinataires         | Hébergeur et stockage d'images Hetzner (Allemagne, UE) ; OVHcloud (registrar, France). Domaine acheté par Weboria : renouvellement coupé à la suppression du compte, le domaine expire à son échéance. |
| Durée de conservation | Durée du contrat ; 30 dernières versions du contenu ; effacement à la suppression du compte. |

## 4. Rédaction et conseils par l'IA

| Rubrique              | Contenu                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Finalité              | Rédiger les textes du site, le rapport mensuel, les conseils et les brouillons de réponse aux avis.                           |
| Base légale           | Exécution du contrat.                                                                                                         |
| Données envoyées      | Métier, activité, statistiques agrégées et anonymes, recherches Google. Jamais les coordonnées des prospects ni le nom des auteurs d'avis. |
| Destinataires         | Anthropic (API Claude, États-Unis, clauses contractuelles types, Data Privacy Framework si le prestataire est certifié ; conditions commerciales de l'API : pas d'entraînement sur les données transmises).                               |
| Durée de conservation | Textes produits : durée du contrat.                                                                                           |

## 5. Notifications et statistiques de visite

| Rubrique              | Contenu                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Finalité              | Prévenir le client d'une demande, envoyer récaps et rapports ; mesurer l'audience des sites.                                    |
| Base légale           | Exécution du contrat (préférences réglables dans Paramètres) ; intérêt légitime pour la mesure d'audience anonyme ; consentement du visiteur (article 82 LIL, article 6.1.a RGPD) pour la mesure avancée. |
| Données               | E-mail et téléphone du client. Mesure anonyme (exemptée, lignes directrices de la CNIL) : statistiques **sans cookie, sans adresse IP stockée, sans identifiant persistant** ; seuls le référent et la campagne (utm) de la première page sont gardés le temps de l'onglet (stockage de session). Mesure avancée, **seulement après « Accepter »** dans le bandeau (« Refuser » au même niveau, choix gardé 6 mois, retrait par « Gérer les cookies ») : identifiant aléatoire propre au site (`localStorage`, 13 mois au plus sans prolongation), identifiant de visite, nombre de visites et date de la première. Preuve du consentement : nombre de choix « Accepter » et « Refuser » par jour, sans identifiant. Aucune mesure ni bandeau si le navigateur envoie Global Privacy Control ou Do Not Track. Concerne aussi weboria.fr (rangé dans le site désigné par `LANDING_SITE_ID`). |
| Destinataires         | Resend (e-mails, États-Unis, clauses contractuelles types, Data Privacy Framework si le prestataire est certifié) ; Brevo (SMS, France).                                                                        |
| Durée de conservation | Événements bruts : 13 mois au plus (partitions mensuelles, 25 mois au maximum par configuration), puis agrégats quotidiens anonymes. |

## 6. Prospects des clients (Weboria sous-traitant)

| Rubrique              | Contenu                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Finalité              | Recevoir et suivre les demandes faites sur le site du client, pour le compte du client.                                     |
| Base légale           | Déterminée par le client (en général : mesures précontractuelles à la demande du prospect).                                 |
| Données               | Nom, e-mail, téléphone, ville, message, historique des échanges ; page d'envoi et provenance indiquée par le navigateur (absente si le navigateur refuse le suivi) ; avec le consentement du visiteur : pages consultées pendant la visite, campagne, nombre de visites et date de la première ; recherche Google si connue. |
| Destinataires         | Le client et ses collaborateurs ; sous-traitants ultérieurs de Weboria (hébergeur, e-mails, SMS).                             |
| Durée de conservation | Réglable par le client : 6 mois, 1, 2 ou 3 ans sans activité (3 ans par défaut, recommandation CNIL). Purge chaque nuit.     |
| Droits                | Le client exerce les droits de ses prospects depuis la fiche (suppression) et l'export ; Weboria l'assiste sur demande.       |

## Sous-traitants techniques communs

- Cloudflare : CDN de la zone de Weboria (landing, tableau de bord, sous-domaines des sites) ;
  voit l'adresse IP des visiteurs en transit, aucune donnée stockée par Weboria. États-Unis,
  clauses contractuelles types, Data Privacy Framework si le prestataire est certifié.
- Sentry : erreurs techniques des services, sans IP, cookies, en-têtes d'authentification ni
  paramètres d'URL, adresses e-mail masquées dans les messages (`libs/server/observability`).
  [Région de stockage : choisir la région UE à la création de l'organisation Sentry.]

## Mesures de sécurité communes

- Isolation des données par site, vérifiée à chaque requête et par des tests automatisés.
- Chiffrement en transit (HTTPS) ; jetons des intégrations Google chiffrés (AES-256-GCM).
- Export complet en libre-service (archive privée, téléchargeable 7 jours par un
  propriétaire connecté), suppression du compte en libre-service.
- Sauvegardes : chaque nuit, chiffrées (age) chez [fournisseur, pays], rétention par cycle de
  vie du bucket (ex. 7 quotidiennes, 4 hebdomadaires, 6 mensuelles) ; les données effacées y
  restent jusqu'à leur rotation. Procédure : docs/exploitation.md.
