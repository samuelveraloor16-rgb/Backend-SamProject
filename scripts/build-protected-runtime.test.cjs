'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { build } = require('./build-protected-runtime.cjs');
const root = path.resolve(__dirname, '..');
it('perfil excluye solo entradas de pruebas, no elimina un import runtime transitivo', () => {
  const ts = require('typescript');
  const config = ts.readConfigFile(path.join(root, 'tsconfig.build.json'), ts.sys.readFile).config;
  expect(config.include).toEqual(['src/**/*.ts']);
  expect(config.compilerOptions.noEmitOnError).toBe(true);
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
  expect(parsed.fileNames.some(f => f.endsWith('app.module.ts'))).toBe(true);
  expect(parsed.fileNames.some(f => f.endsWith('prisma-consultas-operacion-global.ts'))).toBe(true);
  expect(parsed.fileNames.some(f => /\.(spec|test|fixture)\.ts$/.test(f))).toBe(false);
  const entry = path.join(root, 'src/__synthetic_build_entry.ts').replaceAll('\\', '/');
  const fixture = path.join(root, 'src/__synthetic_build_dependency.fixture.ts').replaceAll('\\', '/');
  const virtual = new Map([[entry, "import './__synthetic_build_dependency.fixture';"], [fixture, "export const incompatible: number = 'synthetic';"]]);
  const host = ts.createCompilerHost({ ...parsed.options, noEmit: true });
  const originalExists = host.fileExists, originalRead = host.readFile, originalGet = host.getSourceFile;
  host.fileExists = f => virtual.has(f) || originalExists(f);
  host.readFile = f => virtual.get(f) ?? originalRead(f);
  host.getSourceFile = (f, v, ...rest) => virtual.has(f) ? ts.createSourceFile(f, virtual.get(f), v) : originalGet(f, v, ...rest);
  const program = ts.createProgram([entry], { ...parsed.options, noEmit: true }, host);
  expect(program.getSourceFile(fixture)).toBeDefined();
  expect(ts.getPreEmitDiagnostics(program).some(d => d.code === 2322 && d.file?.fileName === fixture)).toBe(true);
});
it('usa los dos generadores existentes sin migrate/db push/install ni secretos heredados', () => {
  const exists = jest.spyOn(fs, 'existsSync').mockReturnValue(false);
  const stat = jest.spyOn(fs, 'statSync').mockReturnValue({ isFile: () => true });
  const run = jest.fn();
  try {
    build(root, run);
    const args = run.mock.calls.map(c => c[1]);
    expect(args).toHaveLength(4);
    expect(args[0].slice(1)).toEqual(['generate']);
    expect(args[1][0]).toBe(path.join(root, 'scripts/generate-global-private-client.cjs'));
    expect(args[2][0]).toBe(path.join(root, 'scripts/generate-global-pg-local-client.cjs'));
    expect(args[3].slice(1)).toEqual(['build', '--path', 'tsconfig.build.json']);
    const env = run.mock.calls[0][2].env;
    expect(env.DATABASE_URL).toBe('postgresql://offline:offline@127.0.0.1:1/never_connect');
    expect(Object.keys(env).some(k => /SMTP|JWT|AI_|GROQ/.test(k))).toBe(false);
  } finally { exists.mockRestore(); stat.mockRestore(); }
});
it('falla antes de compilar si no termina un generador y rechaza dotenv', () => {
  const exists = jest.spyOn(fs, 'existsSync').mockReturnValue(false);
  const stat = jest.spyOn(fs, 'statSync').mockReturnValue({ isFile: () => true });
  const run = jest.fn(() => { throw Error('SYNTHETIC_BUILD_FAILURE'); });
  try {
    expect(() => build(root, run)).toThrow('SYNTHETIC_BUILD_FAILURE');
    expect(run).toHaveBeenCalledTimes(1);
    exists.mockReturnValue(true);
    expect(() => build(root, run)).toThrow('BUILD_DOTENV_DENIED');
    expect(run).toHaveBeenCalledTimes(1);
  } finally { exists.mockRestore(); stat.mockRestore(); }
});
