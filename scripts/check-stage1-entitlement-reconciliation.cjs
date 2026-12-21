#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sqlPath = path.resolve(
  __dirname, '..', 'supabase', 'migrations',
  '20261221000008_stage1_entitlement_payment_reconciliation.sql'
);
const sql = fs.readFileSync(sqlPath, 'utf8');

const required = [
  /insert\s+into\s+public\.entitlements/i,
  /insert\s+into\s+public\.migration_records/i,
  /insert\s+into\s+public\.migration_reconciliations/i,
  /'practice_pin_orders'/i,
  /'payments'/i,
  /'school_subscriptions'/i,
  /'PRACTICE_PIN'/i,
  /'EXAM_ACCESS'/i,
  /'SUBSCRIPTION'/i,
  /on\s+conflict\s*\(source_table,\s*source_id\)/i,
  /on\s+conflict\s*\(migration_id,\s*source_table,\s*source_id,\s*destination_table\)/i,
  /on\s+conflict\s*\(migration_id,\s*source_table,\s*destination_table\)/i
];

const forbidden = [
  [/drop\s+table|drop\s+column|truncate\s+|alter\s+table\s+public\./i, 'destructive DDL'],
  [/update\s+public\.(payments|practice_pin_orders|practice_pins|school_subscriptions|receipts)\b/i, 'mutates payment/PIN source tables'],
  [/delete\s+from\s+public\.(payments|practice_pin_orders|practice_pins|school_subscriptions|receipts)\b/i, 'deletes payment/PIN history'],
  [/insert\s+into\s+public\.(payments|practice_pin_orders|practice_pins|school_subscriptions|receipts)\b/i, 'writes payment/PIN source tables'],
  [/grant[^\n;]*to\s+(public|anon)\b/i, 'grants to public/anon']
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
