#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sqlPath = path.resolve(__dirname, '..', 'supabase', 'migrations', '20261221000006_stage1_delivery_config_and_attempt_snapshots.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');
const required = [
  /insert\s+into\s+public\.exam_delivery_configs/i,
  /insert\s+into\s+public\.exam_attempt_snapshots/i,
  /insert\s+into\s+public\.migration_records/i,
  /insert\s+into\s+public\.migration_reconciliations/i,
  /from\s+public\.exam_attempts/i,
  /from\s+public\.exams/i,
  /on\s+conflict/i
];
const forbidden = [
  [/drop\s+table|drop\s+column|truncate\s+|alter\s+table\s+public\.(exam_attempts|exams|practice_attempts)\b/i, 'destructive/source-table change'],
  [/update\s+public\.(exam_attempts|exams)\b|delete\s+from\s+public\.(exam_attempts|exams)\b/i, 'mutates source exam tables'],
  [/grant\s+select\s+on\s+public\.exam_attempt_snapshots\s+to\s+(anon|authenticated)/i, 'exposes snapshot table']
];
const errors = [];
for (const p of required) if (!p.test(sql)) errors.push(`missing required pattern: ${p}`);
for (const [p, label] of forbidden) if (p.test(sql)) errors.push(`forbidden pattern: ${label}`);
if (errors.length) { console.error('FAIL'); errors.forEach(e=>console.error('- '+e)); process.exit(1); }
console.log(JSON.stringify({status:'PASS',migration:path.basename(sqlPath)},null,2));
