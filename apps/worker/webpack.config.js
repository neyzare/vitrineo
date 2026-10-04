const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

module.exports = {
  output: {
    path: join(__dirname, '../../dist/apps/worker'),
    clean: true,
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: ['./src/assets'],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: true,
      // Lockfile élagué : dépendances de production figées dans l'image Docker.
      generateLockfile: true,
      // Requises à l'exécution mais invisibles du graphe Nx : client Prisma généré (dossier
      // ignoré par git) et assistants de compilation (importHelpers).
      runtimeDependencies: ['@prisma/client', 'tslib'],
      sourceMap: true,
    }),
  ],
};
