import studio from '@sanity/eslint-config-studio'

export default [
  ...studio,
  {
    files: ['scripts/**/*.js'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
      },
    },
  },
  {
    files: [
      'scripts/seedAboutDevelopment.js',
      'scripts/seedAgendaDevelopment.js',
      'scripts/seedContactDevelopment.js',
      'scripts/seedFriendsDevelopment.js',
      'scripts/seedHomeDevelopment.js',
    ],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'readonly',
        __dirname: 'readonly',
      },
    },
  },
]
