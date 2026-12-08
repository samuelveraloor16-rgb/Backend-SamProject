'use strict';
const { execFileSync } = require('node:child_process');
const path = require('node:path');

test('PowerShell 5.1 externo: preprompt, DPAPI ficticio y rechazos cerrados', () => {
  const env = {};
  for (const name of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATH', 'TEMP', 'TMP', 'LOCALAPPDATA', 'USERPROFILE', 'APPDATA']) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  const powershell = path.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const output = execFileSync(powershell, ['-NoProfile', '-File', path.join(__dirname, 'groq-custodia-preprompt.test.ps1')], {
    cwd: path.join(__dirname, '..'), env, encoding: 'utf8', timeout: 120000, windowsHide: true,
  });
  expect(output.trim()).toBe('PREPROMPT_PS51_16_CHECKS_OK');
}, 130000);
