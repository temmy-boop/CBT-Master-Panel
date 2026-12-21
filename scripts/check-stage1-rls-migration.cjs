#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const sqlPath = path.resolve(__dirname, '..', 'supabase', 'migrations', '20261221000004_stage1_rls_and_safe_reads.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

const requiredPolicies = [
  'pra_self_read', 'pra_staff_read', 'im_self_read', 'im_school_staff_read', 'ent_self_read', 'ent_school_staff_read'
];
const requiredFunctions = [
  'stage1_my_platform_roles', 'stage1_my_memberships', 'stage1_my_entitlements', 'stage1_admin_memberships', 'stage1_admin_migration_status'
];
const forbidden = [
  [/drop\s+policy/i, 'DROP POLICY'],
  [/alter\s+table\s+public\.(profiles|exams|exam_attempts|practice_pins|payments)\b/i, 'alter existing table'],
  [/grant\s+select\s+on\s+public\.(question_banks|questions|question_options|exam_delivery_configs|exam_attempt_snapshots|migration_records|migration_reconciliations|stage1_feature_flags)\s+to\s+(anon|authenticated)/i, 'grant on sensitive table'],
  [/create\s+policy[\s\S]*question_options[\s\S]*select/i, 'question option read policy'],
  [/delete\s+from|truncate\s+|drop\s+table/i, 'destructive SQL']
];
const errors = [];
for (const p of requiredPolicies) if (!new RegExp(`policyname\\s*=\\s*'${p}'`, 'i').test(sql) && !new RegExp(`create policy ${p}\\b`, 'i').test(sql)) errors.push(`missing policy: ${p}`);
for (const f of requiredFunctions) if (!new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${f}\\b`, 'i').test(sql)) errors.push(`missing function: ${f}`);
for (const [p, label] of forbidden) if (p.test(sql)) errors.push(`forbidden pattern: ${label}`);
if (errors.length) { console.error('FAIL'); errors.forEach(e=>console.error('- '+e)); process.exit(1); }
console.log(JSON.stringify({status:'PASS',migration:path.basename(sqlPath),policies:requiredPolicies.length,functions:requiredFunctions.length},null,2));
