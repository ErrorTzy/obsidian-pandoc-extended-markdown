module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'jsdom',
  setupFiles: ['<rootDir>/tests/jestSetup.ts'],
  moduleNameMapper: {
    '^.*__mocks__/obsidian$': '<rootDir>/__mocks__/obsidian.ts',
    '^.*obsidian-extended$': '<rootDir>/__mocks__/obsidian.ts',
    '^obsidian$': '<rootDir>/__mocks__/obsidian.ts',
    '\\.lua$': '<rootDir>/__mocks__/luaFilter.ts'
  },
  transform: {
    '\\.(csl|css|txt)$': '<rootDir>/__mocks__/textTransformer.js'
  },
  testMatch: ['**/*.spec.ts'],
  // Worktrees in .claude/ are copies of the repository, whose specs would run a second time.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/\\.claude/'],
  modulePathIgnorePatterns: ['<rootDir>/\\.claude/'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
  ]
};
