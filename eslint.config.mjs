import js from '@eslint/js';
import globals from 'globals';
export default [
  {ignores:['**/node_modules/**','**/dist/**','**/.next/**','**/.expo/**','**/.turbo/**','**/generated.ts']},
  {files:['**/*.js','**/*.mjs','**/*.jsx'], ...js.configs.recommended,
   languageOptions:{globals:{...globals.node,...globals.browser},parserOptions:{ecmaFeatures:{jsx:true}}},
   rules:{...js.configs.recommended.rules,'no-unused-vars':['error',{varsIgnorePattern:'^([A-Z]|\\$schema$)'}]}}
];
