// Plugin Nx local : ajoute une cible `typecheck` à chaque projet.
// Vérifie tsconfig.app/lib/spec.json sans émettre ; `ngc` pour les projets Angular
// afin de couvrir aussi les templates (strictTemplates).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const TSCONFIGS = ['tsconfig.app.json', 'tsconfig.lib.json', 'tsconfig.spec.json'];

export const createNodesV2 = [
  '**/project.json',
  (projectFiles, _options, context) =>
    projectFiles.map((file) => {
      const root = dirname(file);
      const configs = TSCONFIGS.filter((name) =>
        existsSync(join(context.workspaceRoot, root, name)),
      );
      if (configs.length === 0) {
        return [file, {}];
      }
      const baseConfig = join(context.workspaceRoot, root, 'tsconfig.json');
      const isAngular =
        existsSync(baseConfig) &&
        readFileSync(baseConfig, 'utf8').includes('angularCompilerOptions');
      const commands = configs.map((name) =>
        isAngular && name !== 'tsconfig.spec.json'
          ? `ngc -p ${root}/${name} --noEmit`
          : `tsc -p ${root}/${name} --noEmit`,
      );
      return [
        file,
        {
          projects: {
            [root]: {
              targets: {
                typecheck: {
                  command: commands.join(' && '),
                  cache: true,
                  inputs: ['default', '^default', '{workspaceRoot}/tsconfig.base.json'],
                  outputs: [],
                  dependsOn: ['^typecheck'],
                },
              },
            },
          },
        },
      ];
    }),
];
