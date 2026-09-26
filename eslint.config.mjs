import nx from '@nx/eslint-plugin';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: ['**/dist', '**/out-tsc', '**/vitest.config.*.timestamp*', '**/src/generated/**'],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints: [
            {
              // Dashboard, sites et ui : jamais de code serveur dans le bundle navigateur.
              sourceTag: 'scope:front',
              onlyDependOnLibsWithTags: ['scope:front', 'scope:shared'],
              bannedExternalImports: ['@nestjs/*', '@prisma/*', 'prisma', 'bullmq'],
            },
            {
              sourceTag: 'scope:back',
              onlyDependOnLibsWithTags: ['scope:back', 'scope:shared'],
              bannedExternalImports: ['@angular/*'],
            },
            {
              // Contrats partagés : types purs et zod, sans framework.
              sourceTag: 'scope:shared',
              onlyDependOnLibsWithTags: ['scope:shared'],
              bannedExternalImports: [
                '@angular/*',
                '@nestjs/*',
                '@prisma/*',
                'prisma',
                'bullmq',
                'express',
                'class-validator',
                'class-transformer',
              ],
            },
            {
              sourceTag: 'type:lib',
              onlyDependOnLibsWithTags: ['type:lib'],
            },
          ],
        },
      ],
    },
  },
];
