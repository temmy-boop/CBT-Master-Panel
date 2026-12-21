#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sqlPath = path.resolve(
  __dirname, '..', 'supabase', 'migrations',
  '20261221000007_stage1_compatibility_reads.sql'
);
const sql = fs.readFileSync(sqlPath, 'utf8');

const required = [
  /insert\s+into\s+public\.stage1_feature_flags/i,
  /'stage1_compat_reads'/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_redact_answers\(/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_exam_snapshot_meta\(/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_safe_exam_questions\(/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_my_attempt_receipt\(/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_admin_snapshot_audit\(/i,
  /stage1_feature_enabled\('stage1_compat_reads'\)/i,
  /stage1_feature_enabled\('stage1_immutable_snapshots'\)/i,
  /perform\s+public\.require_staff\('SUPER_ADMIN',\s*'ADMIN'\)/i,
  /revoke\s+all\s+on\s+function/i,
  /grant\s+execute\s+on\s+function/i
];

const forbidden = [
  [/drop\s+table|drop\s+column|truncate\s+|alter\s+table\s+public\./i, 'destructive DDL'],
  [/update\s+public\.(exams|exam_attempts|exam_attempt_snapshots)\b|delete\s+from\s+public\.(exams|exam_attempts|exam_attempt_snapshots)\b/i, 'mutates source/snapshot tables'],
  [/create\s+or\s+replace\s+function\s+public\.(start_exam|submit_exam|practice_tests|start_practice_test|submit_practice_test|public_result)\b/i, 'changes a preserved RPC contract'],
  [/grant[^\n;]*to\s+(public|anon)\b/i, 'grants function access to public/anon'],
  [/jsonb_build_object\([^)]*\bis_correct\b/i, 'returns is_correct in a JSON payload'],
  [/select\s+qo\.is_correct/i, 'selects is_correct from question_options']
];

const errors = [];
for (const p of required) {
  if (!p.test(sql)) errors.push(`missing required pattern: ${p}`);
}
for (const [p, label] of forbidden) {
  if (p.test(sql)) errors.push(`forbidden pattern: ${label}`);
}
if (errors.length) {
  console.error('FAIL');
  errors.forEach((e) => console.error('- ' + e));
  process.exit(1);
}
console.log(JSON.stringify({ status: 'PASS', migration: path.basename(sqlPath) }, null, 2));
