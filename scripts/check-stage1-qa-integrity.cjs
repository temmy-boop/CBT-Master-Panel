#!/usr/bin/env node
// Static check for the read-only staging QA assertion pack.
// Validates required coverage and forbids writes/DDL or disclosure of secrets,
// PIN codes, personal data and answer keys.
const fs = require('fs');
const path = require('path');
const sqlPath = path.resolve(__dirname, '..', 'scripts', 'stage1-qa-integrity-checks.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');

const required = [
  /start_exam/i,
  /submit_exam/i,
  /practice_tests/i,
  /start_practice_test/i,
  /submit_practice_test/i,
  /public\.payments/i,
  /public\.receipts/i,
  /public\.practice_pins/i,
  /public\.practice_pin_orders/i,
  /public\.practice_attempts/i,
  /public\.school_subscriptions/i,
  /public\.exam_attempts/i,
  /'exam_scores'/i,
  /'exam_sittings'/i,
  /'letters'/i,
  /'message_log'/i,
  /'entitlements'/i,
  /'exam_delivery_configs'/i,
  /'exam_attempt_snapshots'/i,
  /'migration_records'/i,
  /'migration_reconciliations'/i,
  /admission_notice_sent_at/i,
  /message_log_created_idx/i,
  /job_application_id/i,
  /result_published/i,
  /stage1_feature_flags/i,
  /stage1_admin_feature_flags/i,
  /stage1_admin_entitlement_summary/i,
  /stage1_admin_security_status/i,
  /has_function_privilege\([^)]*'anon',\s*'EXECUTE'\)/i,
  /information_schema\.role_table_grants/i,
  /duplicate_pin_hashes/i,
  /malformed_exam_questions/i,
  /failed_count/i
];

const forbidden = [
  [/paystack_secret_key|paystack_test_secret_key|code_hint|gateway_payload/i, 'secret/PIN-hint/gateway fields', true],
  [/\bemail\b|exam_no|date_of_birth|is_correct/i, 'personal data or answer-key value field', true],
  [/\bupdate\s+(public|auth)\.|delete\s+from\s+(public|auth)\.|insert\s+into\s+(public|auth)\./i, 'write statement', false],
  [/\b(create|alter|drop|truncate)\s+(table|index|policy|function|view|schema)\b/i, 'DDL statement', false]
];

const errors = [];
for (const p of required) {
  if (!p.test(code)) errors.push(`missing required pattern: ${p}`);
}
for (const [p, label, scanAll] of forbidden) {
  if (p.test(scanAll ? sql : code)) errors.push(`forbidden pattern: ${label}`);
}
if (errors.length) {
  console.error('FAIL');
  errors.forEach((e) => console.error('- ' + e));
  process.exit(1);
}
console.log(JSON.stringify({
  status: 'PASS',
  artifact: path.basename(sqlPath),
  note: 'Read-only staging QA assertions; no secrets, PIN codes, personal data or answer keys.'
}, null, 2));
