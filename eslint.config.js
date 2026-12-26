import js from '@eslint/js';
import globals from 'globals';

function restrict(files, group = []) {
  return {
    files,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/test/**', '**/contracts/**', '**/docs/**', ...group],
              message: '请检查模块依赖方向。'
            }
          ]
        }
      ]
    }
  };
}

export default [
  { ignores: ['coverage/**', 'logs/**'] },
  js.configs.recommended,
  {
    languageOptions: { sourceType: 'module', globals: globals.nodeBuiltin },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'error',
      'no-console': 'error',
      eqeqeq: 'error',
      'prefer-const': 'error',
      'no-var': 'error'
    }
  },
  restrict(['src/**/*.js']),
  restrict(['src/routes/**/*.js'], ['**/service.js', '**/model.js']),
  restrict(['src/api/**/controller.js'], ['**/model.js']),
  restrict(['src/api/**/service.js'], ['fastify', '**/controller.js', '../*/model.js']),
  restrict(['src/api/**/model.js'], ['fastify', '**/service.js', '**/controller.js']),
  restrict(['src/lib/**/*.js'], ['**/api/**'])
];
