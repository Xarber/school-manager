const rules = require('@eslint/js');
const globals = require('globals');

module.exports = [
    { ignores: ['db/files/**'] },
    rules.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: { sourceType: 'commonjs', globals: globals.node },
        rules: {
            // Destructuring here deliberately strips private fields from public records.
            'no-unused-vars': ['error', { ignoreRestSiblings: true, args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none' }],
            'no-throw-literal': 'error',
            'no-unsafe-finally': 'error',
            'no-eval': 'error',
        },
    },
];
