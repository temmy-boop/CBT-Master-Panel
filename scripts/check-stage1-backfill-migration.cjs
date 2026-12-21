#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const sqlPath = path.resolve(
  __dirname,
  '..',
  'supabase',
  'migrations',
  '20261221000003_stage1_backfill_legacy_sources.sql'
);
const sql = fs.readFileSync(sqlPath, 'utf8');

const required = [
  /insert\s+into\s+public\.platform_role_assignments/i,
  /insert\s+into\s+public\.institution_memberships/i,
  /insert\s+into\s+public\.entitlements/i,
  /insert\s+into\s+public\.migration_records/i,
  /insert\s+into\s+public\.migration_reconciliations/i,
  /from\s+public\.profiles/i,
  /from\s+public\.practice_pins/i,
  /from\s+public\.practice_attempts/i,
  /on\s+conflict/i
];

const forbidden = [
  [/drop\s+table/i, 'DROP TABLE'],
  [/drop\s+column/i, 'DROP COLUMN'],
  [/alter\s+table/i, 'ALTER TABLE'],
  [/delete\s+from\s+/i, 'DELETE FROM'],
  [/truncate\s+/i, 'TRUNCATE'],
  [/update\s+public\.(profiles|practice_pins|practice_pin_orders|practice_attempts|exams|exam_attempts|payments|schools|settings)\b/i, 'update existing source table']
];

const errors = [];
for (const p of required) if (!p.test(sql)) errors.push(`missing required pattern: ${p}`);
for (const [p, label] of forbidden) if (p.test(sql)) errors.push(`forbidden pattern: ${label}`);

if (errors.length) {
  console.error('FAIL');
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}
console.log(JSON.stringify({ status: 'PASS', migration: path.basename(sqlPath) }, null, 2));
