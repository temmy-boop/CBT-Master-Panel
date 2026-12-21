#!/usr/bin/env node
// Static validation of the Phase 1 closeout pack.
// Checks ledger ID uniqueness, required closeout sections, and that every
// referenced project artifact exists. Reads only; never applies anything.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const ledgerPath = path.join(root, 'docs', 'migration-ledger.md');
const closeoutPath = path.join(root, 'docs', 'stage1-phase-closeout.md');
const ledger = fs.readFileSync(ledgerPath, 'utf8');
const closeout = fs.readFileSync(closeoutPath, 'utf8');

const errors = [];

// 1) Ledger IDs must be unique (mandatory ledger rule).
const ids = ledger
  .split('\n')
  .filter((line) => /^\|\s*[A-Z0-9-]+\s*\|/.test(line))
  .map((line) => line.split('|')[1].trim())
  .filter((id) => id !== 'ID');
const seen = new Set();
for (const id of ids) {
  if (seen.has(id)) errors.push(`duplicate ledger ID: ${id}`);
  seen.add(id);
}
if (!seen.has('STAGE1-CLOSEOUT')) errors.push('missing STAGE1-CLOSEOUT ledger entry');

// 2) Required closeout sections.
const sections = [
  '1) Phase outcome',
  '2) Master artifact index',
  '3) Dependency / apply graph',
  '4) Residual risk register',
  '5) Handoff / acceptance packet',
  '6) Closeout statement'
];
for (const section of sections) {
  if (!closeout.includes(section)) errors.push(`missing closeout section: ${section}`);
}
if (!/Default is \*\*NO-GO\*\*/.test(closeout)) {
  errors.push('missing default NO-GO statement');
}
if (!/R15/.test(closeout)) errors.push('missing R15 staging QA risk');

// 3) Every referenced project artifact must exist.
const refs = new Set();
for (const match of closeout.matchAll(/`((?:docs|scripts|supabase|src)\/[^`]+)`/g)) {
  refs.add(match[1]);
}
for (const ref of refs) {
  if (!fs.existsSync(path.join(root, ref))) errors.push(`missing referenced artifact: ${ref}`);
}

// 4) Preflight must include all eleven static checks (including this one).
const preflight = fs.readFileSync(path.join(root, 'scripts', 'stage1-preflight.cjs'), 'utf8');
const checkNames = [...preflight.matchAll(/'(check-[^']+\.cjs)'/g)].map((m) => m[1]);
if (checkNames.length !== 11) {
  errors.push(`preflight static check count = ${checkNames.length}, expected 11`);
}

if (errors.length) {
  console.error('FAIL');
  errors.forEach((e) => console.error('- ' + e));
  process.exit(1);
}
console.log(JSON.stringify({
  status: 'PASS',
  ledger_ids: ids.length,
  referenced_artifacts: refs.size,
  static_checks: checkNames.length,
  note: 'Read-only closeout validation; no apply action.'
}, null, 2));
