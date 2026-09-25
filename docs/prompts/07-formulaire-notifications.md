# Étape 07 — Formulaire des sites, prospects et notifications

- Formulaire de devis/contact sur les sites clients : champs, case « urgent »,
  Cloudflare Turnstile, rate limiting, site résolu depuis le Host côté serveur.
- `POST /public/leads` crée le Lead (source et page d'arrivée incluses) puis enfile un job
  `notifications`.
- Clic sur le bouton d'appel des sites : événement `call_click` (analytics).
- Worker : e-mail « Nouvelle demande » (Resend + React Email ou MJML, fidèle à
  `EmailDemande.html`), SMS Brevo si urgent et activé, relance si non traité après le délai
  choisi. Jobs idempotents, retries.
- Paramètres de notification respectés (voir `AppParametres.html`).
En local, les e-mails partent vers Mailpit.

Terminé quand : envoyer le formulaire crée le prospect, l'e-mail arrive dans Mailpit, le
SMS est simulé en local, et la relance se déclenche.
