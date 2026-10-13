# Registre des traitements de Vitrio

> **Modèle à faire relire par un juriste.** Ce registre a été rédigé à partir du
> fonctionnement réel de l'application (étape 14). Il n'a pas encore été validé : les
> mentions entre crochets sont à compléter, les bases légales et les durées à confirmer.

Responsable de traitement : [raison sociale de Vitrio], [adresse], [SIREN].
Contact pour la protection des données : [adresse e-mail dédiée].
Dernière mise à jour : 4 octobre 2026.

Vitrio intervient avec deux rôles :

- **responsable de traitement** pour les données de ses clients (les professionnels qui
  utilisent Vitrio) : traitements 1 à 5 ;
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
| Destinataires         | Équipe Vitrio habilitée ; hébergeur [nom, pays].                                                              |
| Durée de conservation | Durée du contrat. Suppression du compte : site hors ligne dès la demande, données effacées par une tâche de fond dans la foulée (reprise automatique chaque nuit en cas d'échec). |
| Sécurité              | Sessions opaques dont seule l'empreinte est stockée ; jetons d'invitation à usage unique, 7 jours.           |

## 2. Abonnement et facturation

| Rubrique              | Contenu                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| Finalité              | Encaisser l'abonnement, produire les factures.                                                  |
| Base légale           | Exécution du contrat ; obligation légale (comptabilité).                                         |
| Données               | Formule, statut, résumé de carte (marque, 4 derniers chiffres), factures.                       |
| Destinataires         | Stripe (prestataire de paiement, [pays, garanties de transfert]).                               |
| Durée de conservation | Factures : conservées chez Stripe ; client Stripe (coordonnées, moyen de paiement) supprimé avec le compte. **À valider par le juriste** : l'article L123-22 du Code de commerce impose 10 ans de conservation à Vitrio, alors que sa copie est effacée. |

## 3. Site du client et noms de domaine

| Rubrique              | Contenu                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------- |
| Finalité              | Héberger et publier le site, réserver et renouveler le nom de domaine.                      |
| Base légale           | Exécution du contrat.                                                                       |
| Données               | Contenus du site, coordonnées professionnelles, photos (métadonnées EXIF et GPS retirées).  |
| Destinataires         | Hébergeur et stockage d'images [nom, pays] ; OVHcloud (registrar, France). Domaine acheté par Vitrio : renouvellement coupé à la suppression du compte, le domaine expire à son échéance. |
| Durée de conservation | Durée du contrat ; 30 dernières versions du contenu ; effacement à la suppression du compte. |

## 4. Rédaction et conseils par l'IA

| Rubrique              | Contenu                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Finalité              | Rédiger les textes du site, le rapport mensuel, les conseils et les brouillons de réponse aux avis.                           |
| Base légale           | Exécution du contrat.                                                                                                         |
| Données envoyées      | Métier, activité, statistiques agrégées et anonymes, recherches Google. Jamais les coordonnées des prospects ni le nom des auteurs d'avis. |
| Destinataires         | Anthropic (API Claude, [pays, garanties de transfert, absence d'entraînement sur les données]).                               |
| Durée de conservation | Textes produits : durée du contrat.                                                                                           |

## 5. Notifications et statistiques de visite

| Rubrique              | Contenu                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Finalité              | Prévenir le client d'une demande, envoyer récaps et rapports ; mesurer l'audience des sites.                                    |
| Base légale           | Exécution du contrat (préférences réglables dans Paramètres) ; intérêt légitime pour la mesure d'audience anonyme ; consentement du visiteur (article 82 LIL, article 6.1.a RGPD) pour la mesure avancée. |
| Données               | E-mail et téléphone du client. Mesure anonyme (exemptée, lignes directrices de la CNIL) : statistiques **sans cookie, sans adresse IP stockée, sans identifiant persistant** ; seuls le référent et la campagne (utm) de la première page sont gardés le temps de l'onglet (stockage de session). Mesure avancée, **seulement après « Accepter »** dans le bandeau (« Refuser » au même niveau, choix gardé 6 mois, retrait par « Gérer les cookies ») : identifiant aléatoire propre au site (`localStorage`, 13 mois au plus sans prolongation), identifiant de visite, nombre de visites et date de la première. Preuve du consentement : nombre de choix « Accepter » et « Refuser » par jour, sans identifiant. Aucune mesure ni bandeau si le navigateur envoie Global Privacy Control ou Do Not Track. Concerne aussi vitrio.fr (rangé dans le site désigné par `LANDING_SITE_ID`). |
| Destinataires         | Prestataire d'e-mails [nom, pays] ; Brevo (SMS, France).                                                                        |
| Durée de conservation | Événements bruts : 13 mois au plus (partitions mensuelles, 25 mois au maximum par configuration), puis agrégats quotidiens anonymes. |

## 6. Prospects des clients (Vitrio sous-traitant)

| Rubrique              | Contenu                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Finalité              | Recevoir et suivre les demandes faites sur le site du client, pour le compte du client.                                     |
| Base légale           | Déterminée par le client (en général : mesures précontractuelles à la demande du prospect).                                 |
| Données               | Nom, e-mail, téléphone, ville, message, historique des échanges ; page d'envoi et provenance indiquée par le navigateur (absente si le navigateur refuse le suivi) ; avec le consentement du visiteur : pages consultées pendant la visite, campagne, nombre de visites et date de la première ; recherche Google si connue. |
| Destinataires         | Le client et ses collaborateurs ; sous-traitants ultérieurs de Vitrio (hébergeur, e-mails, SMS).                             |
| Durée de conservation | Réglable par le client : 6 mois, 1, 2 ou 3 ans sans activité (3 ans par défaut, recommandation CNIL). Purge chaque nuit.     |
| Droits                | Le client exerce les droits de ses prospects depuis la fiche (suppression) et l'export ; Vitrio l'assiste sur demande.       |

## Sous-traitants techniques communs

- Cloudflare : CDN de la zone de Vitrio (landing, tableau de bord, sous-domaines des sites) ;
  voit l'adresse IP des visiteurs en transit, aucune donnée stockée par Vitrio. [Pays, garanties
  de transfert.]
- Sentry : erreurs techniques des services, sans IP, cookies, en-têtes d'authentification ni
  paramètres d'URL (`libs/server/observability`). [Région de stockage, garanties.]

## Mesures de sécurité communes

- Isolation des données par site, vérifiée à chaque requête et par des tests automatisés.
- Chiffrement en transit (HTTPS) ; jetons des intégrations Google chiffrés (AES-256-GCM).
- Export complet en libre-service (archive privée, téléchargeable 7 jours par un
  propriétaire connecté), suppression du compte en libre-service.
- Sauvegardes : chaque nuit, chiffrées (age) chez [fournisseur, pays], rétention par cycle de
  vie du bucket (ex. 7 quotidiennes, 4 hebdomadaires, 6 mensuelles) ; les données effacées y
  restent jusqu'à leur rotation. Procédure : docs/exploitation.md.
