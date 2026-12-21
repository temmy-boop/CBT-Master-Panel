#!/usr/bin/env node
// Stage 1 local preflight. Runs only static safety checks; never applies SQL.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const checks = [
  'check-stage0-repair-migration.cjs',
  'check-stage1-migration.cjs',
  'check-stage1-backfill-migration.cjs',
  'check-stage1-rls-migration.cjs',
  'check-stage1-question-bank-backfill.cjs',
  'check-stage1-snapshot-migration.cjs',
  'check-stage1-compat-reads.cjs',
  'check-stage1-entitlement-reconciliation.cjs',
  'check-stage1-admin-read-pack.cjs',
  'check-stage1-qa-integrity.cjs',
  'check-stage1-closeout.cjs'
];

const docs = [
  'docs/stage0-final-report.md',
  'docs/migration-ledger.md',
  'docs/backup-restore-runbook.md',
  'docs/stage1-apply-runbook.md',
  'docs/stage1-go-no-go-checklist.md',
  'docs/stage1-apply-command-sheet.md',
  'docs/stage1-snapshot-rpc-compatibility.md',
  'docs/stage1-entitlement-payment-reconciliation.md',
  'docs/stage1-security-hardening-plan.md',
  'docs/stage1-admin-ui-readiness.md',
  'docs/stage1-admin-read-pack.md',
  'docs/stage1-qa-staging-checklist.md',
  'docs/stage1-phase-closeout.md'
];

let failed = false;

console.log('Stage 1 preflight (local, read-only)\n');
console.log('Static checks:');
for (const name of checks) {
  const script = path.join(root, 'scripts', name);
  const result = spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true
  });
  const ok = result.status === 0;
  if (!ok) failed = true;
  const out = ((result.stdout || '') + (result.stderr || '')).trim().replace(/\s+/g, ' ');
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(46)} ${ok ? '' : out}`);
}

console.log('\nRequired documents:');
for (const doc of docs) {
  const exists = fs.existsSync(path.join(root, doc));
  if (!exists) failed = true;
  console.log(`  ${exists ? 'PASS' : 'FAIL'}  ${doc}`);
}

console.log('\nOVERALL: ' + (failed ? 'FAIL' : 'PASS'));
if (failed) process.exit(1);
