// La landing n'exécute aucun JavaScript dans le navigateur : chaque page est pré-rendue au
// build (main.server.ts), sans hydratation. Ce point d'entrée, exigé par le build, reste
// volontairement vide ; scripts/postbuild.mjs retire de toute façon les balises <script>.
export {};
