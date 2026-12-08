'use strict';
const { validateMetadata, checkCredentialAcl, collectMetadata, PRIVATE, TARGET, ancestors } = require('./validate-credential-acl.cjs');
function fixture() {
  const sid = 'S-1-5-21-871035131-2588789623-1886727440-1001';
  const ace = { sid, accessType: 'Allow', rights: 2032127, isInherited: false, inheritanceFlags: 3, propagationFlags: 0 };
  return {
    currentUserSid: sid,
    chain: ancestors(TARGET).map((p, i) => ({ path: p, canonicalPath: p, reparsePoint: false, isDirectory: i !== 0 })),
    directory: { path: PRIVATE, canonicalPath: PRIVATE, ownerSid: sid, protected: true, rules: [{ ...ace }] },
    file: { path: TARGET, canonicalPath: TARGET, ownerSid: sid, protected: false,
      rules: [{ ...ace, isInherited: true, inheritanceFlags: 0 }] },
  };
}
test('accepts only verified effective user inheritance from protected private', () => {
  expect(validateMetadata(fixture())).toEqual({ ok: true, mode: 'verified-parent-inheritance' });
});
test('retains strict protected-file control', () => {
  const m = fixture(); m.file.protected = true; m.file.rules[0].isInherited = false;
  expect(validateMetadata(m)).toEqual({ ok: true, mode: 'protected-file' });
});
const cases = [
  ['unprotected parent', m => { m.directory.protected = false; }],
  ['inherited parent ACE', m => { m.directory.rules[0].isInherited = true; }],
  ['file owner', m => { m.file.ownerSid = 'S-1-5-18'; }],
  ['parent owner', m => { m.directory.ownerSid = 'S-1-5-18'; }],
  ['extra parent principal', m => { m.directory.rules.push({ ...m.directory.rules[0], sid: 'S-1-5-18' }); }],
  ['explicit extra', m => { m.file.rules.push({ ...m.file.rules[0], isInherited: false }); }],
  ['inherited extra', m => { m.file.rules.push({ ...m.file.rules[0] }); }],
  ['SYSTEM instead of user', m => { m.file.rules[0].sid = 'S-1-5-18'; }],
  ['Administrators instead of user', m => { m.file.rules[0].sid = 'S-1-5-32-544'; }],
  ['deny', m => { m.file.rules[0].accessType = 'Deny'; }],
  ['rights mismatch', m => { m.file.rules[0].rights = 1179785; }],
  ['NoPropagate', m => { m.directory.rules[0].propagationFlags = 1; }],
  ['InheritOnly', m => { m.directory.rules[0].propagationFlags = 2; }],
  ['missing ObjectInherit', m => { m.directory.rules[0].inheritanceFlags = 1; }],
  ['wrong file flags', m => { m.file.rules[0].inheritanceFlags = 3; }],
  ['explicit unprotected file', m => { m.file.rules[0].isInherited = false; }],
  ['protected but inherited file', m => { m.file.protected = true; }],
  ['target mismatch', m => { m.file.path += '.other'; }],
  ['parent mismatch', m => { m.directory.path += '-other'; }],
  ['canonical file mismatch', m => { m.file.canonicalPath += '.other'; }],
  ['canonical parent mismatch', m => { m.directory.canonicalPath += '-other'; }],
  ['canonical ancestor mismatch', m => { m.chain[2].canonicalPath += '-other'; }],
  ['reparse ancestor', m => { m.chain[2].reparsePoint = true; }],
  ['reparse target', m => { m.chain[0].reparsePoint = true; }],
  ['missing ancestor', m => { m.chain.pop(); }],
  ['directory as file', m => { m.chain[0].isDirectory = true; }],
  ['missing ACL', m => { delete m.file; }],
  ['missing rule flags', m => { delete m.file.rules[0].propagationFlags; }],
  ['missing current identity', m => { delete m.currentUserSid; }],
];
test.each(cases)('rejects %s', (_label, mutate) => {
  const m = fixture(); mutate(m); expect(validateMetadata(m).ok).toBe(false);
});
test.each([null, {}, undefined])('fails closed on missing metadata %p', m => {
  expect(validateMetadata(m).ok).toBe(false);
});
test('OS error is sanitized; injected collector exercises real wrapper', () => {
  expect(checkCredentialAcl(() => { throw new Error('DO_NOT_ECHO_PRIVATE'); }))
    .toEqual({ ok: false, reason: 'Credential custody metadata rejected' });
  expect(checkCredentialAcl(() => fixture()).ok).toBe(true);
});
test.each([{ status: 1, stderr: 'PRIVATE' }, { status: 0, error: new Error('PRIVATE') },
  { status: 0, stdout: '{broken' }, { status: 0, stdout: '' }])('collector failure stays closed', result => {
  expect(checkCredentialAcl(() => collectMetadata(() => result)).ok).toBe(false);
});
test('collector invokes only fixed metadata script and validates actual returned metadata', () => {
  const run = jest.fn(() => ({ status: 0, stdout: JSON.stringify(fixture()) }));
  expect(checkCredentialAcl(() => collectMetadata(run)).ok).toBe(true);
  expect(run.mock.calls[0][0]).toBe('powershell.exe');
  expect(run.mock.calls[0][1]).toContain('-File');
  expect(run.mock.calls[0][1].at(-1)).toMatch(/collect-credential-acl\.ps1$/);
});
