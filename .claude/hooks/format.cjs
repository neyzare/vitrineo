// Formate automatiquement chaque fichier modifié par Claude (Prettier).
// Silencieux en cas d'erreur : ne bloque jamais Claude.
const { execSync } = require('child_process');
let input = '';
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  try {
    const file = JSON.parse(input)?.tool_input?.file_path;
    if (file && /\.(ts|tsx|js|mjs|cjs|html|scss|css|json|md|prisma)$/.test(file) && !file.endsWith('.prisma')) {
      execSync(`npx --no-install prettier --write "${file}"`, { stdio: 'ignore' });
    }
    if (file && file.endsWith('.prisma')) {
      execSync('npx --no-install prisma format', { stdio: 'ignore' });
    }
  } catch (_) {}
  process.exit(0);
});
