#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sqlPath = path.resolve(
  __dirname, '..', 'supabase', 'migrations',
  '20261221000009_stage1_admin_read_pack.sql'
);
const sql = fs.readFileSync(sqlPath, 'utf8');
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');

const required = [
  /create\s+or\s+replace\s+function\s+public\.stage1_admin_feature_flags\(/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_admin_entitlement_summary\(/i,
  /create\s+or\s+replace\s+function\s+public\.stage1_admin_security_status\(/i,
  /perform\s+public\.require_staff\('SUPER_ADMIN',\s*'ADMIN'\)/i,
  /has_table_privilege\('authenticated',\s*'public\.exams',\s*'SELECT'\)/i,
  /has_function_privilege\([^)]*'anon'[^)]*'EXECUTE'/i,
  /has_function_privilege\([^)]*'authenticated'[^)]*'EXECUTE'/i,
  /from\s+public\.stage1_feature_flags/i,
  /from\s+public\.entitlements/i,
  /from\s+public\.practice_pins/i,
  /(?:from|join)\s+public\.practice_pin_orders/i,
  /revoke\s+all\s+on\s+function\s+public\.stage1_admin_feature_flags\(\)\s+from\s+public,\s*anon,\s*authenticated/i,
  /revoke\s+all\s+on\s+function\s+public\.stage1_admin_entitlement_summary\(\)\s+from\s+public,\s*anon,\s*authenticated/i,
  /revoke\s+all\s+on\s+function\s+public\.stage1_admin_security_status\(\)\s+from\s+public,\s*anon,\s*authenticated/i,
  /grant\s+execute\s+on\s+function\s+public\.stage1_admin_feature_flags\(\)\s+to\s+authenticated/i,
  /grant\s+execute\s+on\s+function\s+public\.stage1_admin_entitlement_summary\(\)\s+to\s+authenticated/i,
  /grant\s+execute\s+on\s+function\s+public\.stage1_admin_security_status\(\)\s+to\s+authenticated/i
];

const forbidden = [
  [/drop\s+table|drop\s+column|truncate\s+|alter\s+table\s+public\./i, 'destructive DDL'],
  [/update\s+public\.(payments|practice_pins|practice_pin_orders|school_subscriptions|entitlements)\b/i, 'mutates source/ledger tables'],
  [/delete\s+from\s+public\./i, 'deletes rows'],
  [/insert\s+into\s+public\./i, 'writes rows'],
  [/grant[^\n;]*to\s+(public|anon)\b/i, 'grants to public/anon'],
  [/paystack_secret_key|paystack_test_secret_key|code_hash|code_hint|gateway_payload/i, 'secret/PIN/payload field'],
  [/correctOption|is_correct|date_of_birth|exam_no|\bemail\b/i, 'answer key or personal data field']
];

const errors = [];
for (const p of required) {
  if (!p.test(code)) errors.push(`missing required pattern: ${p}`);
}
for (const [p, label] of forbidden) {
  if (p.test(code)) errors.push(`forbidden pattern: ${label}`);
}
if (errors.length) {
  console.error('FAIL');
  errors.forEach((e) => console.error('- ' + e));
  process.exit(1);
}
console.log(JSON.stringify({ status: 'PASS', migration: path.basename(sqlPath) }, null, 2));
