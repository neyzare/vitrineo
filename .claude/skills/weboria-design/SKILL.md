---
name: weboria-design
description: Design system et maquettes de Weboria. À utiliser dès qu'on crée ou modifie un écran, un composant visuel, un e-mail ou un template de site client.
---

# Design system Weboria

## Source de vérité
- Maquettes : `design/maquettes/<Écran>.html`. Les lire (HTML) avant de coder l'écran :
  couleurs, espacements, tailles et textes exacts y sont.
- Correspondance : Main=landing, Connexion, Onb1Metier…Onb6Succes, AppAccueil, AppProspects
  (kanban), AppProspectsListe (liste + fiche), AppVisibilite, AppMonSite, AppConseils,
  AppAbonnement, AppParametres, MobileAccueil, MobileProspects, MobileFiche, EmailDemande,
  EmailRapport, DesignSystem.

## Tokens (à définir dans Tailwind, jamais de hex en dur dans les composants)
- primary #0E7C66, primary-dark #0A5C4C, primary-soft #E2F3EE
- accent #F59E0B (boutons d'appel des sites clients), accent-soft #FEF3C7
- ink #0F172A, ink-2 #334155, muted #5B6472, faint #66707C (maquettes : #737C88, foncé pour
  le contraste AA des petits textes)
- line #E4E6E1, surface #FFFFFF, background #F5F6F2
- toggle-off #8A94A3 (maquettes : #CBD5E1, foncé pour que la piste reste visible)
- Statuts prospects : nouveau #2563EB, à rappeler #D97706, devis envoyé #7C3AED,
  gagné #0E7C66, perdu #94A3B8 ; erreur #DC2626 ; succès #16A34A
- Site client (template Moderne) : fond héros #0B3B33
- Polices : « Bricolage Grotesque » (titres, chiffres clés), « Figtree » (texte).
- Rayons : 8 px (petits contrôles), 10 px (boutons, champs), 14 px (cartes), 16-18 px (blocs).
- Espacements par pas de 4 px. Icônes : lucide (trait 2 px).

## Composants de base (libs/ui)
Button (primary, secondary, dark, accent, ghost, danger ; sm, md, lg), Badge (+ StatusBadge),
Card, KpiCard (valeur, variation, mini-barres), Input, Select, Textarea, Toggle,
SegmentedControl, Avatar (initiales), IconTile, Sidebar, TopBar, PageHeader,
LeadRow, ProspectCard (kanban), DataTable, Drawer, Timeline, ProgressBar, EmptyState.

## Règles
- Accessibilité : vrais <button>/<a>, labels sur les champs, aria-label sur les boutons
  icône, contraste AA, cibles tactiles ≥ 44 px sur mobile.
- Responsive : le dashboard doit fonctionner sur mobile (voir maquettes Mobile*).
- Pas d'emoji dans l'interface. Textes en français, sentence case.
- Vérification visuelle : utiliser l'agent `ui-verifier` (Playwright) en fin d'écran.
