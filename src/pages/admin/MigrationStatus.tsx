import { useQuery } from '@tanstack/react-query';
import { CreditCard, Flag, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Badge, Button, Card, Spinner } from '@/components/ui';

type Readiness = {
  stage1_reference_tenancy: boolean;
  stage1_entitlements: boolean;
  stage1_immutable_snapshots: boolean;
  exam_categories: number;
  exam_years: number;
  subjects: number;
  question_banks: number;
  questions: number;
  institution_memberships: number;
  entitlements: number;
  migration_records: number;
};

type Reconciliation = {
  id: string;
  migration_id: string;
  source_table: string;
  destination_table: string;
  expected_count: number;
  actual_count: number;
  failed_count: number;
  status: string;
  error_summary: string | null;
  created_at: string;
  updated_at: string;
};

type MigrationRecord = {
  id: string;
  migration_id: string;
  source_table: string;
  source_id: string;
  destination_table: string;
  destination_id: string;
  status: string;
  error: string | null;
  created_at: string;
};

type MigrationStatusPayload = {
  reconciliations: Reconciliation[];
  recent_records: MigrationRecord[];
};

type FeatureFlag = {
  name: string;
  enabled: boolean;
  description: string | null;
};

type EntitlementSummary = {
  source_table: string;
  status: string;
  entitlement_type: string;
  count: number;
};

type SecurityStatus = {
  audited_at: string | null;
  exams_read_exposes_answers: boolean | null;
  public_result_anon_executable: boolean | null;
  paystack_admin_scope_wide: boolean | null;
  practice_pin_reusable: boolean | null;
};

function isMissingRpc(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /could not find the function|function .* does not exist|42883/i.test(message);
}

function tone(status: string): 'green' | 'amber' | 'red' | 'slate' | 'blue' {
  const s = status.toUpperCase();
  if (['COMPLETE', 'APPLIED', 'RECONCILED', 'ACTIVE'].includes(s)) return 'green';
  if (['PENDING', 'RUNNING', 'SKIPPED'].includes(s)) return 'amber';
  if (['FAILED'].includes(s)) return 'red';
  return 'slate';
}

function boolTone(value: boolean): 'green' | 'slate' {
  return value ? 'green' : 'slate';
}

export default function MigrationStatus() {
  const readiness = useQuery({
    queryKey: ['admin', 'stage1-readiness'],
    queryFn: async (): Promise<Readiness> => {
      const { data, error } = await supabase.rpc('stage1_readiness');
      if (error) throw error;
      return data as Readiness;
    },
  });

  const status = useQuery({
    queryKey: ['admin', 'stage1-migration-status'],
    queryFn: async (): Promise<MigrationStatusPayload> => {
      const { data, error } = await supabase.rpc('stage1_admin_migration_status', {
        p_migration_id: null,
      });
      if (error) throw error;
      return (data ?? { reconciliations: [], recent_records: [] }) as MigrationStatusPayload;
    },
  });

  // Core RPCs come from Steps 1 and 4. Optional detail RPCs are planned for a
  // later additive pack; they are queried only when the core pack is deployed.
  const coreNotDeployed =
    (readiness.isError && isMissingRpc(readiness.error)) ||
    (status.isError && isMissingRpc(status.error));

  const featureFlags = useQuery({
    queryKey: ['admin', 'stage1-feature-flags'],
    enabled: !coreNotDeployed,
    queryFn: async (): Promise<FeatureFlag[]> => {
      const { data, error } = await supabase.rpc('stage1_admin_feature_flags');
      if (error) throw error;
      return (data ?? []) as FeatureFlag[];
    },
  });

  const entitlementSummary = useQuery({
    queryKey: ['admin', 'stage1-entitlement-summary'],
    enabled: !coreNotDeployed,
    queryFn: async (): Promise<EntitlementSummary[]> => {
      const { data, error } = await supabase.rpc('stage1_admin_entitlement_summary');
      if (error) throw error;
      return (data ?? []) as EntitlementSummary[];
    },
  });

  const securityStatus = useQuery({
    queryKey: ['admin', 'stage1-security-status'],
    enabled: !coreNotDeployed,
    queryFn: async (): Promise<SecurityStatus> => {
      const { data, error } = await supabase.rpc('stage1_admin_security_status');
      if (error) throw error;
      return (data ?? {}) as SecurityStatus;
    },
  });

  const detailNotDeployed =
    (featureFlags.isError && isMissingRpc(featureFlags.error)) ||
    (entitlementSummary.isError && isMissingRpc(entitlementSummary.error)) ||
    (securityStatus.isError && isMissingRpc(securityStatus.error));

  const notDeployed = coreNotDeployed || detailNotDeployed;

  const flagRows: Array<{ name: string; enabled: boolean | null; planned?: boolean }> = [
    { name: 'stage1_reference_tenancy', enabled: readiness.data?.stage1_reference_tenancy ?? null },
    { name: 'stage1_entitlements', enabled: readiness.data?.stage1_entitlements ?? null },
    { name: 'stage1_immutable_snapshots', enabled: readiness.data?.stage1_immutable_snapshots ?? null },
    {
      name: 'stage1_compat_reads',
      enabled: featureFlags.data?.find((f) => f.name === 'stage1_compat_reads')?.enabled ?? null,
    },
    { name: 'stage1_hardening_reads', enabled: null, planned: true },
    { name: 'stage1_hardening_writes', enabled: null, planned: true },
  ];

  const securityChecks: Array<{ label: string; value: boolean | null }> = [
    { label: 'exams_read answer-key exposure', value: securityStatus.data?.exams_read_exposes_answers ?? null },
    { label: 'public_result anonymous lookup', value: securityStatus.data?.public_result_anon_executable ?? null },
    { label: 'Global Paystack admin scope', value: securityStatus.data?.paystack_admin_scope_wide ?? null },
    { label: 'Practice PIN reuse', value: securityStatus.data?.practice_pin_reusable ?? null },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-plum">Migration / Stage 1 status</h1>
          <p className="mt-1 text-sm text-slate-500">
            Read-only view of additive Stage 1 readiness and migration ledger records. No schema changes are run from this page.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void readiness.refetch();
            void status.refetch();
            void featureFlags.refetch();
            void entitlementSummary.refetch();
            void securityStatus.refetch();
          }}
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <Alert tone="warning">
        Stage 0 is not approved. This page only reads status when Stage 1 objects exist. Apply migrations only after backup/restore gates pass and explicit approval.
      </Alert>

      {notDeployed && (
        <Alert tone="info">
          Stage 1 status/detail RPCs are not deployed in this environment yet. This is expected before the Stage 1 SQL pack is applied. Prepared items are shown below as NOT DEPLOYED / PREPARED.
        </Alert>
      )}

      {!notDeployed && readiness.isError && (
        <Alert tone="error">{(readiness.error as Error).message}</Alert>
      )}
      {!notDeployed && status.isError && (
        <Alert tone="error">{(status.error as Error).message}</Alert>
      )}
      {!notDeployed && featureFlags.isError && (
        <Alert tone="error">{(featureFlags.error as Error).message}</Alert>
      )}
      {!notDeployed && entitlementSummary.isError && (
        <Alert tone="error">{(entitlementSummary.error as Error).message}</Alert>
      )}
      {!notDeployed && securityStatus.isError && (
        <Alert tone="error">{(securityStatus.error as Error).message}</Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Reference/tenancy</p>
          <div className="mt-2">
            {readiness.isLoading ? <Spinner /> : readiness.data ? (
              <Badge tone={boolTone(readiness.data.stage1_reference_tenancy)}>
                {readiness.data.stage1_reference_tenancy ? 'ENABLED' : 'DISABLED'}
              </Badge>
            ) : <Badge tone="slate">UNKNOWN</Badge>}
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Entitlements</p>
          <div className="mt-2">
            {readiness.isLoading ? <Spinner /> : readiness.data ? (
              <Badge tone={boolTone(readiness.data.stage1_entitlements)}>
                {readiness.data.stage1_entitlements ? 'ENABLED' : 'DISABLED'}
              </Badge>
            ) : <Badge tone="slate">UNKNOWN</Badge>}
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Immutable snapshots</p>
          <div className="mt-2">
            {readiness.isLoading ? <Spinner /> : readiness.data ? (
              <Badge tone={boolTone(readiness.data.stage1_immutable_snapshots)}>
                {readiness.data.stage1_immutable_snapshots ? 'ENABLED' : 'DISABLED'}
              </Badge>
            ) : <Badge tone="slate">UNKNOWN</Badge>}
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Migration records</p>
          <p className="mt-2 text-2xl font-black text-slate-800">
            {readiness.isLoading ? '...' : readiness.data?.migration_records ?? '-'}
          </p>
        </Card>
      </div>

      <Card className="p-0 overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="font-bold text-slate-800">Readiness counts</h2>
        </div>
        {readiness.isLoading ? (
          <div className="flex items-center gap-3 p-4 text-sm text-slate-500"><Spinner /> Loading...</div>
        ) : readiness.data ? (
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            {([
              ['Exam categories', readiness.data.exam_categories],
              ['Exam years', readiness.data.exam_years],
              ['Subjects', readiness.data.subjects],
              ['Question banks', readiness.data.question_banks],
              ['Questions', readiness.data.questions],
              ['Memberships', readiness.data.institution_memberships],
              ['Entitlements', readiness.data.entitlements],
              ['Migration records', readiness.data.migration_records],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
                <p className="mt-1 text-lg font-bold text-slate-800">{value}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-4 text-sm text-slate-500">No readiness data.</p>
        )}
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="font-bold text-slate-800">Reconciliations</h2>
        </div>
        {status.isLoading ? (
          <div className="flex items-center gap-3 p-4 text-sm text-slate-500"><Spinner /> Loading...</div>
        ) : (status.data?.reconciliations?.length ?? 0) === 0 ? (
          <p className="p-4 text-sm text-slate-500">No reconciliation rows yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-bold">Migration</th>
                  <th className="px-4 py-3 font-bold">Source to destination</th>
                  <th className="px-4 py-3 font-bold">Expected</th>
                  <th className="px-4 py-3 font-bold">Actual</th>
                  <th className="px-4 py-3 font-bold">Failed</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {status.data?.reconciliations.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.migration_id}</td>
                    <td className="px-4 py-3 text-slate-700">{row.source_table} to {row.destination_table}</td>
                    <td className="px-4 py-3">{row.expected_count}</td>
                    <td className="px-4 py-3">{row.actual_count}</td>
                    <td className="px-4 py-3">{row.failed_count}</td>
                    <td className="px-4 py-3">
                      <Badge tone={tone(row.status)}>{row.status}</Badge>
                      {row.error_summary && <p className="mt-1 text-[11px] text-rose-500">{row.error_summary}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="font-bold text-slate-800">Recent migration records</h2>
        </div>
        {status.isLoading ? (
          <div className="flex items-center gap-3 p-4 text-sm text-slate-500"><Spinner /> Loading...</div>
        ) : (status.data?.recent_records?.length ?? 0) === 0 ? (
          <p className="p-4 text-sm text-slate-500">No migration records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-bold">When</th>
                  <th className="px-4 py-3 font-bold">Migration</th>
                  <th className="px-4 py-3 font-bold">Source</th>
                  <th className="px-4 py-3 font-bold">Destination</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {status.data?.recent_records.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{new Date(row.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.migration_id}</td>
                    <td className="px-4 py-3 text-slate-700">{row.source_table}:{row.source_id}</td>
                    <td className="px-4 py-3 text-slate-700">{row.destination_table}</td>
                    <td className="px-4 py-3">
                      <Badge tone={tone(row.status)}>{row.status}</Badge>
                      {row.error && <p className="mt-1 text-[11px] text-rose-500">{row.error}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <Flag className="h-4 w-4 text-plum" />
          <h2 className="font-bold text-slate-800">Stage 1 feature flags</h2>
        </div>
        {readiness.isLoading ? (
          <div className="flex items-center gap-3 p-4 text-sm text-slate-500"><Spinner /> Loading...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-bold">Flag</th>
                  <th className="px-4 py-3 font-bold">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flagRows.map((row) => (
                  <tr key={row.name}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.name}</td>
                    <td className="px-4 py-3">
                      {row.enabled === true ? (
                        <Badge tone="green">ENABLED</Badge>
                      ) : row.enabled === false ? (
                        <Badge tone="slate">DISABLED</Badge>
                      ) : (
                        <Badge tone={row.planned ? 'blue' : 'slate'}>
                          {row.planned ? 'PLANNED / NOT DEPLOYED' : 'NOT DEPLOYED'}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <CreditCard className="h-4 w-4 text-plum" />
          <h2 className="font-bold text-slate-800">Entitlement summary</h2>
        </div>
        {coreNotDeployed ? (
          <p className="p-4 text-sm text-slate-500">Stage 1 entitlement RPCs are not deployed.</p>
        ) : entitlementSummary.isLoading ? (
          <div className="flex items-center gap-3 p-4 text-sm text-slate-500"><Spinner /> Loading...</div>
        ) : (entitlementSummary.data?.length ?? 0) > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-bold">Source</th>
                  <th className="px-4 py-3 font-bold">Type</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold">Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entitlementSummary.data?.map((row, index) => (
                  <tr key={`${row.source_table}-${row.entitlement_type}-${row.status}-${index}`}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.source_table}</td>
                    <td className="px-4 py-3 text-slate-700">{row.entitlement_type}</td>
                    <td className="px-4 py-3"><Badge tone={tone(row.status)}>{row.status}</Badge></td>
                    <td className="px-4 py-3 font-bold text-slate-800">{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-4 text-sm text-slate-500">
            Detailed entitlement RPC not deployed or no rows yet. Total from readiness:{' '}
            <span className="font-bold text-slate-700">{readiness.data?.entitlements ?? '-'}</span>.
          </p>
        )}
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <ShieldCheck className="h-4 w-4 text-plum" />
          <h2 className="font-bold text-slate-800">Security audit readiness</h2>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          {securityChecks.map((check) => (
            <div key={check.label} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{check.label}</p>
              <div className="mt-2">
                {check.value === true ? (
                  <Badge tone="red">OPEN / REVIEW</Badge>
                ) : check.value === false ? (
                  <Badge tone="green">CLEAR</Badge>
                ) : (
                  <Badge tone="slate">PREPARED / NOT APPLIED</Badge>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="border-t border-slate-100 px-4 py-3 text-[11px] text-slate-400">
          {securityStatus.data?.audited_at
            ? `Live audit snapshot: ${new Date(securityStatus.data.audited_at).toLocaleString()}.`
            : 'Live audit RPC not deployed; values above reflect the prepared hardening plan only.'}
        </p>
      </Card>
    </div>
  );
}

