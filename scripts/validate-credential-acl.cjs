'use strict';
const path = require('node:path').win32;
const { spawnSync } = require('node:child_process');

// Fixed destination: no caller-supplied credential paths or directory wildcards.
const PRIVATE = path.resolve(__dirname, '../.expo-go-sandbox-b679e217/private');
const TARGET = path.join(PRIVATE, 'credentials.json');
const FULL_CONTROL = 2032127;
const FAILURE = Object.freeze({ ok: false, reason: 'Credential custody metadata rejected' });

function ancestors(file) {
  const result = [];
  for (let item = file;; item = path.dirname(item)) {
    result.push(item);
    if (path.dirname(item) === item) return result;
  }
}

// Pure policy; metadata must come from the trusted OS collector, not a credential JSON.
function validateMetadata(m) {
  try {
    if (!m || !/^S-1-5-21-\d+-\d+-\d+-\d+$/.test(m.currentUserSid)) return FAILURE;
    const chain = ancestors(TARGET);
    if (!Array.isArray(m.chain) || m.chain.length !== chain.length) return FAILURE;
    if (!m.chain.every((item, i) => item.path === chain[i] && item.canonicalPath === chain[i]
      && item.reparsePoint === false && item.isDirectory === (i !== 0))) return FAILURE;
    const dir = m.directory, file = m.file;
    if (!dir || !file || dir.path !== PRIVATE || file.path !== TARGET
      || dir.canonicalPath !== PRIVATE || file.canonicalPath !== TARGET
      || dir.ownerSid !== m.currentUserSid || file.ownerSid !== m.currentUserSid
      || dir.protected !== true || typeof file.protected !== 'boolean') return FAILURE;
    // Exactly one current-user ACE: no groups, denies, duplicates or explicit additions.
    function onlyRule(acl, inherited, inheritanceFlags) {
      if (!Array.isArray(acl.rules) || acl.rules.length !== 1) return false;
      const r = acl.rules[0];
      return r.sid === m.currentUserSid && r.accessType === 'Allow'
        && r.rights === FULL_CONTROL && r.isInherited === inherited
        && r.inheritanceFlags === inheritanceFlags && r.propagationFlags === 0;
    }
    // ContainerInherit | ObjectInherit, without InheritOnly or NoPropagateInherit.
    if (!onlyRule(dir, false, 3)) return FAILURE;
    // A file receives effective rights, not the directory's propagation flags.
    if (!onlyRule(file, !file.protected, 0)) return FAILURE;
    return { ok: true, mode: file.protected ? 'protected-file' : 'verified-parent-inheritance' };
  } catch { return FAILURE; }
}

function collectMetadata(run = spawnSync) {
  try {
    const script = path.join(__dirname, 'collect-credential-acl.ps1');
    const r = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', script],
      { encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 });
    if (!r || r.error || r.status !== 0 || r.signal || !r.stdout) throw new Error(FAILURE.reason);
    return JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
  } catch { throw new Error(FAILURE.reason); }
}

function checkCredentialAcl(collector = collectMetadata) {
  try { return validateMetadata(collector()); } catch { return FAILURE; }
}

if (require.main === module) {
  const result = checkCredentialAcl();
  console.log(JSON.stringify(result)); // Never echo OS stderr, exception messages or private content.
  process.exitCode = result.ok ? 0 : 1;
}
module.exports = { validateMetadata, collectMetadata, checkCredentialAcl, PRIVATE, TARGET, ancestors };
