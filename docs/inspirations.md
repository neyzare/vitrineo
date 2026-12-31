# Sites d'inspiration

Des sites que je trouve réussis, par catégorie de métier. L'IA qui rédige et compose les sites
des clients s'en inspire : ordre des sections, ton, angle des textes, style conseillé.

**Comment ça marche**

1. J'ajoute une ligne sous la bonne catégorie : l'adresse du site, puis ce qui me plaît.
2. Je lance `/inspirations` dans Claude Code : il visite les sites, en tire des notes par
   catégorie et les écrit dans `apps/worker/src/ai/category-inspirations.ts`.
3. Je relis ces notes (c'est ce que l'IA reçoit), puis commit et PR comme d'habitude.

**Ce que l'IA en fait, et ce qu'elle n'en fait pas**

- Elle reprend des idées de structure, de ton et d'angle. Elle ne copie jamais un texte, un
  nom, une photo ni une mise en page : ces sites appartiennent à d'autres.
- Elle compose toujours avec les styles, sections et dispositions de Vitrio. Un effet visuel
  absent de Vitrio ne peut pas être reproduit : `/inspirations` le signale à part, comme une
  idée de design à étudier.
- Elle ne visite pas ces sites pendant une inscription : seules les notes lui sont transmises.

Format d'une ligne : `- https://exemple.fr : ce que j'aime (facultatif)`

## Bâtiment

## Beauté et bien-être

## Santé

## Sport

## Commerce

## Restauration

## Services
