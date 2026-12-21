#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const sqlPath = path.resolve(
  __dirname,
  '..',
  'supabase',
  'migrations',
  '20261221000001_stage1_reference_tenancy.sql'
);
const sql = fs.readFileSync(sqlPath, 'utf8');

const requiredTables = [
  'stage1_feature_flags',
  'platform_role_assignments',
  'institution_memberships',
  'exam_categories',
  'exam_years',
  'subjects',
  'question_banks',
  'questions',
  'question_options',
  'exam_delivery_configs',
  'exam_attempt_snapshots',
  'entitlements',
  'migration_records',
  'migration_reconciliations'
];

const requiredFunctions = [
  'stage1_feature_enabled',
  'has_institution_role',
  'admin_stage1_set_feature_flag',
  'admin_stage1_set_membership',
  'stage1_readiness'
];

const forbiddenPatterns = [
  [/drop\s+table/i, 'DROP TABLE'],
  [/drop\s+column/i, 'DROP COLUMN'],
  [/alter\s+table\s+public\.\w+\s+rename/i, 'table/column rename'],
  [/truncate\s+/i, 'TRUNCATE'],
  [/delete\s+from\s+public\./i, 'DELETE FROM public table'],
  [/update\s+public\.(exams|exam_attempts|practice_pins|payments|profiles|schools|settings)\b/i, 'UPDATE existing sensitive table'],
  [/drop\s+function\s+public\.(start_exam|submit_exam|practice_tests|start_practice_test|submit_practice_test)/i, 'drop preserved RPC']
];

const errors = [];

for (const table of requiredTables) {
  if (!new RegExp(`create\\s+table\\s+if\\s+not\\s+exists\\s+public\\.${table}\\b`, 'i').test(sql)) {
    errors.push(`missing additive table definition: ${table}`);
  }
  if (!new RegExp(`alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`, 'i').test(sql)) {
    errors.push(`missing RLS enable: ${table}`);
  }
}

for (const fn of requiredFunctions) {
  if (!new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\b`, 'i').test(sql)) {
    errors.push(`missing function: ${fn}`);
  }
}

for (const [pattern, label] of forbiddenPatterns) {
  if (pattern.test(sql)) errors.push(`forbidden operation detected: ${label}`);
}

const sensitiveTables = requiredTables.filter(
  (t) => !['exam_categories', 'exam_years', 'subjects'].includes(t)
);
for (const table of sensitiveTables) {
  const grantPattern = new RegExp(
    `grant\\s+(select|all)[^;]*\\bon\\s+public\\.${table}\\b[^;]*\\bto\\s+(anon|authenticated)`,
    'i'
  );
  if (grantPattern.test(sql)) {
    errors.push(`direct browser grant on sensitive table: ${table}`);
  }
}

if (errors.length) {
  console.error('FAIL');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      status: 'PASS',
      migration: path.relative(path.resolve(__dirname, '..'), sqlPath),
      tablesChecked: requiredTables.length,
      functionsChecked: requiredFunctions.length,
      forbiddenChecks: forbiddenPatterns.length
    },
    null,
    2
  )
);
