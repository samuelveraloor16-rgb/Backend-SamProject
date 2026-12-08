module.exports = {
  rootDir: '../..',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/harness/solo-inapp/*.spec.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/harness/solo-inapp/tsconfig.json' }] },
  cacheDirectory: '<rootDir>/.artifacts/solo-inapp-jest-cache',
};
