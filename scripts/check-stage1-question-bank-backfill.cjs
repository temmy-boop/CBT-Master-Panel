#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const sqlPath = path.resolve(__dirname, '..', 'supabase', 'migrations', '20261221000005_stage1_backfill_question_bank_from_exams.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');
const required = [
  /insert\s+into\s+public\.question_banks/i,
  /insert\s+into\s+public\.questions/i,
  /insert\s+into\s+public\.question_options/i,
  /insert\s+into\s+public\.migration_records/i,
  /insert\s+into\s+public\.migration_reconciliations/i,
  /from\s+public\.exams/i,
  /jsonb_array_elements/i,
  /on\s+conflict/i
];
const forbidden = [
  [/drop\s+table|drop\s+column|alter\s+table\s+public\.(exams|exam_attempts|practice_attempts)\b|truncate\s+/i, 'destructive/source-table change'],
  [/update\s+public\.exams\b|delete\s+from\s+public\.exams\b/i, 'mutates source exams'],
  [/delete\s+from\s+public\.(questions|question_options|question_banks)\b/i, 'deletes target rows']
];
const errors = [];
for (const p of required) if (!p.test(sql)) errors.push(`missing required pattern: ${p}`);
for (const [p, label] of forbidden) if (p.test(sql)) errors.push(`forbidden pattern: ${label}`);
if (errors.length) { console.error('FAIL'); errors.forEach(e=>console.error('- '+e)); process.exit(1); }
console.log(JSON.stringify({status:'PASS',migration:path.basename(sqlPath)},null,2));
