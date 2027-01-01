#!/usr/bin/env node
/**
 * Stage 0 read-only live snapshot / durable logical data backup.
 *
 * Reads the local keys file at runtime (never prints or commits secrets) and
 * exports ONLY public table row data via PostgREST with the service-role key.
 * No DDL/DML/migration is executed against production.
 *
 * Output: .stage0-backup/<UTC timestamp>/ (gitignored)
 *   - data/<table>.json  (one file per public base table)
 *   - table_counts.json
 *   - stage1_rpc_probe.json
 *   - manifest.json (SHA-256 of every exported file)
 *
 * This is a logical data-only export, NOT a physical restore point or PITR.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');

const root = path.resolve(__dirname, '..');
const keysFile = process.env.CBT_KEYS_FILE || 'C:/Users/US/Desktop/CBT Exam Panel_Keys.txt';
const keyText = fs.readFileSync(keysFile, 'utf8');
function getKey(name) {
  const m = keyText.match(new RegExp('(?:^|\\r?\\n)\\s*' + name + '\\s*[:=]\\s*(.+?)\\s*(?:\\r?\\n|$)'));
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
}
const baseUrl = getKey('Supabase Url').replace(/\/+$/, '');
const serviceKey = getKey('ServiceRole');
if (!baseUrl || !serviceKey) {
  console.error('Missing Supabase Url or ServiceRole in keys file');
  process.exit(1);
}

// Public base tables observed in the Stage 0 baseline (docs/migration-baseline-stage0.md §2).
const TABLES = [
  'admission_sequences', 'applications', 'audit_logs', 'cutoffs', 'exam_attendance',
  'exam_attempts', 'exam_centres', 'exam_scores', 'exam_sittings', 'exam_subjects',
  'exams', 'fee_structures', 'job_applications', 'job_openings', 'letters',
  'message_log', 'notifications', 'parent_children', 'parents', 'payments',
  'pin_orders', 'pins', 'platform_settings', 'portal_state', 'practice_attempts',
  'practice_pin_orders', 'practice_pins', 'profiles', 'receipts', 'school_state',
  'school_subscriptions', 'schools', 'sessions', 'settings', 'students',
  'subscription_plans',
];

const STAGE1_RPCS = [
  'stage1_readiness',
  'stage1_admin_migration_status',
  'stage1_admin_feature_flags',
  'stage1_admin_entitlement_summary',
  'stage1_admin_security_status',
];

function api(pathname, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(baseUrl + pathname, {
      method,
      headers: {
        apikey: serviceKey,
        Authorization: 'Bearer ' + serviceKey,
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        ok: res.statusCode >= 200 && res.statusCode < 300,
        status: res.statusCode,
        headers: res.headers,
        text: () => Promise.resolve(Buffer.concat(chunks).toString('utf8')),
        json: () => Promise.resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))),
      }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase();
}

(async () => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = path.join(root, '.stage0-backup', stamp);
  const dataDir = path.join(dir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const files = [];
  const counts = {};
  let totalRows = 0;
  let failures = 0;

  for (const table of TABLES) {
    const res = await api(`/rest/v1/${table}?select=*`, {
      headers: { Range: '0-9999', Prefer: 'count=exact' },
    });
    if (!res.ok) {
      counts[table] = 'ERROR ' + res.status;
      failures++;
      continue;
    }
    const rows = await res.json();
    const content = Buffer.from(JSON.stringify(rows, null, 2) + '\n', 'utf8');
    const rel = `data/${table}.json`;
    fs.writeFileSync(path.join(dir, rel), content);
    files.push({ file: rel, bytes: content.length, sha256: sha256(content) });
    const cr = res.headers['content-range'] || '';
    const exact = cr.includes('/') ? Number(cr.split('/')[1]) : rows.length;
    counts[table] = Number.isFinite(exact) ? exact : rows.length;
    totalRows += counts[table];
  }

  const rpcProbe = {};
  for (const fn of STAGE1_RPCS) {
    const res = await api(`/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    rpcProbe[fn] = res.ok ? 'APPLIED' : `NOT_APPLIED_HTTP_${res.status}`;
  }

  function writeJson(rel, obj) {
    const buf = Buffer.from(JSON.stringify(obj, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, rel), buf);
    files.push({ file: rel, bytes: buf.length, sha256: sha256(buf) });
  }

  writeJson('table_counts.json', { capturedAt: new Date().toISOString(), totalRows, failures, counts });
  writeJson('stage1_rpc_probe.json', rpcProbe);

  const manifest = {
    capturedAt: new Date().toISOString(),
    classification: 'read-only logical data-only export (NOT a physical restore point / PITR)',
    tableCount: TABLES.length,
    totalRows,
    failures,
    files,
  };
  const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'manifest.json'), manifestBuf);

  const manifestSha = sha256(manifestBuf);
  const localMigrationFiles = fs.readdirSync(path.join(root, 'supabase/migrations'))
    .filter((f) => f.endsWith('.sql')).sort();
  const migrationHashes = localMigrationFiles.map((f) => ({
    file: f,
    sha256: sha256(fs.readFileSync(path.join(root, 'supabase/migrations', f))),
  }));
  fs.writeFileSync(
    path.join(dir, 'local_migration_hashes.json'),
    JSON.stringify({ count: migrationHashes.length, files: migrationHashes }, null, 2) + '\n',
  );

  console.log(JSON.stringify({
    dir: path.relative(root, dir),
    tableCount: TABLES.length,
    totalRows,
    failures,
    manifestSha256: manifestSha,
    stage1RpcProbe: rpcProbe,
    localMigrations: migrationHashes.length,
  }, null, 2));
})().catch((e) => { console.error(String(e)); process.exit(1); });
