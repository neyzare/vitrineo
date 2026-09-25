# Étape 11 — Abonnements Stripe

- Produits et prix Stripe pour Essentiel, Pro, Premium (mensuel et annuel), créés par un
  script idempotent.
- Checkout lors de l'étape Formule de l'inscription, portail client pour changer de
  formule, moyen de paiement, factures, résiliation.
- Webhooks (corps brut, signature vérifiée, idempotence) : création/mise à jour/fin
  d'abonnement, paiement réussi/échoué, factures → Subscription et Invoice en base.
- Droits par formule (feature flags côté API ET dashboard) : ex. module prospects et
  conseils IA réservés à Pro et plus.
- Paiement échoué : bandeau dans le dashboard, e-mail, période de grâce, puis site mis
  en pause (page propre, jamais d'erreur).
- Écran Abonnement selon `AppAbonnement.html`.
Tests avec Stripe CLI (`stripe listen`) documentés dans le README.

Terminé quand : souscrire, changer de formule et résilier fonctionnent de bout en bout en
mode test, et les droits suivent la formule.
