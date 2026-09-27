import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

export default [
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'vt',
          style: 'camelCase',
        },
      ],
      // Alias habituels d'un design system : `class` fusionné avec les classes du composant,
      // attributs ARIA et `checked` lisibles côté template.
      '@angular-eslint/no-input-rename': [
        'error',
        { allowedNames: ['class', 'aria-label', 'aria-labelledby', 'checked', 'vtCellRows'] },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'vt',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    // Override or add rules here
    rules: {},
  },
];
