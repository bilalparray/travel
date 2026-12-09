import js from '@eslint/js';
import angular from 'angular-eslint';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/dist/**', '**/.angular/**', '.npm-cache/**', 'apps/api/src/generated/**'] },
  { files: ['**/*.ts'], extends: [js.configs.recommended, ...ts.configs.recommended] },
  {
    files: ['apps/{admin,website}/**/*.ts'],
    extends: [...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
  },
  {
    files: ['apps/{admin,website}/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
  },
);
