module.exports = {
  rootDir: '../../..',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/integration/prisma-consultas-local/preflight.test.cjs', '<rootDir>/test/integration/prisma-consultas-local/observer.spec.ts', '<rootDir>/test/integration/prisma-consultas-local/readonly.test.cjs'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }] },
};
