#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const sqlPath = path.resolve(
  __dirname,
  '..',
  'supabase',
  'migrations',
  '20261221000002_repair_missing_admissions_scoring_sittings_letters_notifications.sql'
);
const sql = fs.readFileSync(sqlPath, 'utf8');

const requiredFunctions = [
  'admin_admit_application',
  'admin_save_scores',
  'admin_import_scores',
  'admin_save_cutoff',
  'admin_compute_outcomes',
  'admin_save_sitting',
  'admin_delete_sitting',
  'admin_set_attendance',
  'issue_letter',
  'verify_letter'
];

const mustNotRedefine = [
  'start_exam',
  'submit_exam',
  'practice_tests',
  'start_practice_test',
  'submit_practice_test',
  'admin_publish_results',
  'public_result'
];

const forbiddenPatterns = [
  [/drop\s+table/i, 'DROP TABLE'],
  [/drop\s+column/i, 'DROP COLUMN'],
  [/alter\s+table\s+public\.\w+\s+drop\b/i, 'ALTER TABLE DROP'],
  [/truncate\s+/i, 'TRUNCATE'],
  [/drop\s+function\s+public\.(start_exam|submit_exam|practice_tests|start_practice_test|submit_practice_test|admin_publish_results|public_result)\b/i, 'drop preserved RPC'],
  [/alter\s+table\s+public\.\w+\s+rename/i, 'rename']
];

const errors = [];
for (const fn of requiredFunctions) {
  if (!new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\b`, 'i').test(sql)) {
    errors.push(`missing function definition: ${fn}`);
  }
}
for (const fn of mustNotRedefine) {
  if (new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\b`, 'i').test(sql)) {
    errors.push(`must not redefine preserved/existing function: ${fn}`);
  }
}
if (!/add\s+column\s+if\s+not\s+exists\s+admission_notice_sent_at/i.test(sql)) {
  errors.push('missing additive column: applications.admission_notice_sent_at');
}
if (!/create\s+index\s+if\s+not\s+exists\s+message_log_created_idx/i.test(sql)) {
  errors.push('missing additive index: message_log_created_idx');
}
for (const [pattern, label] of forbiddenPatterns) {
  if (pattern.test(sql)) errors.push(`forbidden/risky pattern: ${label}`);
}

if (errors.length) {
  console.error('FAIL');
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}
console.log(JSON.stringify({
  status: 'PASS',
  migration: path.relative(path.resolve(__dirname, '..'), sqlPath),
  requiredFunctions: requiredFunctions.length,
  preservedFunctionsProtected: mustNotRedefine.length,
  note: 'Contains function-body DML as in original migrations 11-15; no destructive DDL or preserved-RPC redefinition.'
}, null, 2));
