# Étape 05 — Prospects (mini-CRM)

API module leads : liste paginée et filtrable (statut, source, recherche texte), détail
avec historique, création manuelle, changement de statut (crée un LeadEvent), montant du
devis, date de relance, note, suppression (RGPD), export CSV. Compteurs par statut.
Dashboard :
- Vue Kanban (`AppProspects.html`) avec glisser-déposer entre colonnes (Angular CDK
  drag-drop), mise à jour optimiste et retour arrière en cas d'erreur.
- Vue Liste + tiroir de fiche (`AppProspectsListe.html`) : actions Appeler (tel:),
  E-mail (mailto:), SMS (sms:), marquer gagné, historique, note enregistrée automatiquement.
- Indicateurs en haut (devis en cours, taux de conversion, délai moyen de rappel).
- Version mobile selon `MobileProspects.html` et `MobileFiche.html`.

Terminé quand : les deux vues correspondent aux maquettes, le drag & drop persiste, l'export
CSV fonctionne et les tests d'isolation couvrent le module leads.
