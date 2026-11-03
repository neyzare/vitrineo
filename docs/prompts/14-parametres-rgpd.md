# Étape 14 — Paramètres et RGPD

Écran selon `AppParametres.html` (onglets Entreprise, Notifications, Données et RGPD, Accès) :
- Préférences de notification appliquées par le worker.
- Durée de conservation des prospects + job quotidien de purge.
- Export complet des données (job qui produit une archive CSV/JSON, lien de
  téléchargement temporaire envoyé par e-mail).
- Suppression de compte : confirmation forte, résiliation Stripe, suppression des données
  et des fichiers S3, mise hors ligne du site.
- Accès : inviter un collaborateur sur un site (rôle).
- Registre des traitements et page de confidentialité de Weboria (modèles à relire par
  un juriste, signalés comme tels).

Terminé quand : purge, export et suppression sont testés de bout en bout.
