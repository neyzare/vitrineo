// Minifie le script des sites (src/tracker/site.js) vers public/site.js, servi tel quel.
// Échoue si le résultat dépasse 3 ko : le script doit rester minuscule (étape 08, bandeau).
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 3072;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const result = await build({
  entryPoints: [resolve(root, 'src/tracker/site.js')],
  minify: true,
  target: 'es2022',
  tsconfigRaw: {},
  write: false,
});
const code = result.outputFiles[0].contents;
if (code.byteLength >= MAX_BYTES) {
  console.error(`site.js : ${code.byteLength} octets minifié, limite ${MAX_BYTES}.`);
  process.exit(1);
}
writeFileSync(resolve(root, 'public/site.js'), code);
console.log(`site.js : ${code.byteLength} octets minifié.`);
