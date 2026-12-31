import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  Eye,
  History,
  Layers,
  Lock,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Alert, Badge, Button, Card, Collapsible, FullPageLoader, Input } from '@/components/ui';
import { Flash, type FlashMessage, type FlashTone } from '@/components/ui/Flash';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/context';
import { useProfile } from '@/auth/useProfile';
import { EXAM_MANAGER_ROLES, canAccess } from '@/auth/role';
import {
  appendActivityLog,
  cachePaper,
  clearActivityLog,
  loadActivityLog,
  loadCachedPapers,
  mergePaperSources,
  parseCataloguePaper,
  parsePaperRow,
  pruneServerReadableFromCache,
  removeCachedPaper,
  type ActivityEntry,
  type CachedPaperEntry,
  type CataloguePaper,
  type PaperRecord,
  type PaperViewItem,
} from '@/lib/questionBankStore';
import { checkPublishReadiness } from '@/lib/questionBank';
import {
  BANK_PURPOSE_OPTIONS,
  categoryDisplayLabel,
  downloadQuestionsCsv,
  downloadQuestionsJson,
  statusTone,
  type PaperFormState,
} from './qbank/shared';
import { PaperWorkspace } from './qbank/Workspace';
import { ReadOnlyPaperView } from './qbank/PaperDetailDrawer';
import { ImportWizard } from './qbank/ImportWizard';
import { CrossPaperExplorer } from './qbank/CrossPaperExplorer';

const SELECT_CLASS =
  'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-plum focus:outline-none focus:ring-2 focus:ring-plum/20';

interface SaveExamMeta {
  kind: 'save' | 'import' | 'copy';
  summary?: string;
  detail?: string;
  importedCount?: number;
}

type ActiveView =
  | { kind: 'workspace'; item: PaperViewItem }
  | { kind: 'new'; overrides: Partial<PaperFormState> }
  | { kind: 'readonly'; item: PaperViewItem }
  | null;

type MainTab = 'papers' | 'import' | 'explore' | 'activity';

function isMainTab(value: string | null): value is MainTab {
  return value === 'papers' || value === 'import' || value === 'explore' || value === 'activity';
}

function isBankPurpose(purpose: string): boolean {
  return purpose !== 'ADMISSION' && purpose !== 'RECRUITMENT';
}

function emptyNewRecord(): PaperRecord {
  return {
    id: '',
    title: '',
    subject: '',
    purpose: 'GENERIC',
    year: null,
    job_opening_id: null,
    class_level: '',
    duration: 30,
    total_marks: 100,
    pass_mark: 50,
    questions: [],
    status: 'Draft',
    session_id: null,
  };
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function QuestionBankAdmin() {
  const { session } = useAuth();
  const profile = useProfile();
  const queryClient = useQueryClient();
  const userId = session?.user.id ?? '';
  const role = profile.data?.role ?? null;
  const allowed = canAccess(role, EXAM_MANAGER_ROLES);

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const [tab, setTab] = useState<MainTab>(() => (isMainTab(initialTabParam) ? initialTabParam : 'papers'));
  const [activeView, setActiveView] = useState<ActiveView>(null);

  function changeTab(next: MainTab) {
    setTab(next);
    if (next !== 'papers') setActiveView(null);
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'papers') params.delete('tab');
        else params.set('tab', next);
        return params;
      },
      { replace: true },
    );
  }

  // Respond to external deep links such as /admin/question-bank?tab=import.
  const urlTabParam = searchParams.get('tab');
  useEffect(() => {
    const next: MainTab = isMainTab(urlTabParam) ? urlTabParam : 'papers';
    setTab((prev) => {
      if (prev !== next) {
        if (next !== 'papers') setActiveView(null);
        return next;
      }
      return prev;
    });
  }, [urlTabParam]);
  const [flash, setFlash] = useState<FlashMessage | null>(null);
  const [saving, setSaving] = useState(false);

  const [cached, setCached] = useState<CachedPaperEntry[]>(() => (userId ? loadCachedPapers(userId) : []));
  const [activity, setActivity] = useState<ActivityEntry[]>(() => (userId ? loadActivityLog(userId) : []));
  const [confirmClearLog, setConfirmClearLog] = useState(false);
  const [confirmRemoveCacheId, setConfirmRemoveCacheId] = useState<string | null>(null);

  // Papers list filters.
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'bank' | 'all'>('bank');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [originFilter, setOriginFilter] = useState('all');

  useEffect(() => {
    if (!userId) return;
    setCached(loadCachedPapers(userId));
    setActivity(loadActivityLog(userId));
  }, [userId]);

  const notify = useCallback((tone: FlashTone, text: string) => {
    setFlash({ tone, text });
  }, []);

  const directQuery = useQuery({
    queryKey: ['admin', 'question-bank-exams'],
    enabled: allowed,
    queryFn: async (): Promise<PaperRecord[]> => {
      const { data, error } = await supabase
        .from('exams')
        .select(
          'id, title, subject, purpose, year, job_opening_id, class_level, duration, total_marks, pass_mark, questions, status, session_id, created_at, updated_at',
        )
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw new Error(error.message);
      const out: PaperRecord[] = [];
      for (const row of data ?? []) {
        const parsed = parsePaperRow(row);
        if (parsed) out.push(parsed);
      }
      return out;
    },
  });

  const catalogueQuery = useQuery({
    queryKey: ['admin', 'question-bank-catalogue'],
    enabled: allowed,
    queryFn: async (): Promise<CataloguePaper[]> => {
      const { data, error } = await supabase.rpc('practice_tests');
      if (error) throw new Error(error.message);
      const out: CataloguePaper[] = [];
      for (const row of (data ?? []) as unknown[]) {
        const parsed = parseCataloguePaper(row);
        if (parsed) out.push(parsed);
      }
      return out;
    },
  });

  // Drop device copies once the server row is directly readable by this user.
  useEffect(() => {
    if (!userId || !directQuery.data) return;
    const pruned = pruneServerReadableFromCache(
      userId,
      directQuery.data.map((p) => p.id),
    );
    setCached(pruned);
  }, [userId, directQuery.data]);

  const directExams = useMemo(() => directQuery.data ?? [], [directQuery.data]);
  const catalogue = useMemo(() => catalogueQuery.data ?? [], [catalogueQuery.data]);

  const papers = useMemo(
    () => mergePaperSources({ directExams, cached, catalogue }),
    [directExams, cached, catalogue],
  );

  const subjectSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const item of papers) {
      if (item.subject && item.subject.trim()) set.add(item.subject.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [papers]);

  const defaultReviewer = profile.data?.full_name || session?.user.email || '';

  /**
   * Single persistence path for all question-bank saves.
   * Calls live `admin_save_exam(p jsonb)`, verifies the returned row and question
   * count, caches the returned full row per user (needed when RLS hides the paper
   * on subsequent direct SELECTs), logs browser-local activity, and refreshes lists.
   */
  const onSaveExam = useCallback(
    async (payload: Record<string, unknown>, meta: SaveExamMeta): Promise<PaperRecord> => {
      const { data, error } = await supabase.rpc('admin_save_exam', { p: payload });
      if (error) throw new Error(error.message);
      if (!data || typeof data !== 'object') {
        throw new Error('The server did not return the saved exam row. Please check the paper list before retrying.');
      }

      const raw = data as Record<string, unknown>;
      const sentQuestions = Array.isArray(payload.questions) ? payload.questions.length : 0;
      const returnedQuestions = Array.isArray(raw.questions) ? raw.questions.length : -1;

      const saved = parsePaperRow(raw);
      if (!saved || !saved.id) {
        throw new Error('Saved exam response could not be read. Refresh the paper list to confirm what was saved.');
      }

      if (returnedQuestions !== sentQuestions) {
        notify(
          'warning',
          `Server returned ${returnedQuestions} question(s) for “${saved.title}” while ${sentQuestions} were sent. Review the paper before publishing.`,
        );
      }

      if (userId) {
        const cachedResult = cachePaper(userId, saved);
        setCached(cachedResult.entries);
        const summary =
          meta.summary ??
          `Saved “${saved.title}” (${saved.questions.length} question(s), ${saved.status}) via ${meta.kind === 'import' ? 'import' : meta.kind === 'copy' ? 'cross-paper copy' : 'editor'}`;
        const nextLog = appendActivityLog(userId, {
          kind: meta.kind,
          summary,
          detail:
            meta.detail ??
            `Status: ${saved.status} · Purpose: ${saved.purpose} · ID: ${saved.id}${cachedResult.ok ? '' : ' · (browser storage full: cached only in memory this session)'}`,
        });
        setActivity(nextLog);
      }

      void queryClient.invalidateQueries({ queryKey: ['admin', 'question-bank-exams'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'exams'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'question-bank-catalogue'] });
      void queryClient.invalidateQueries({ queryKey: ['practice-tests'] });
      void queryClient.invalidateQueries({ queryKey: ['read-cbt-tests'] });

      return saved;
    },
    [queryClient, userId, notify],
  );

  const stats = useMemo(() => {
    const bankItems = papers.filter((p) => isBankPurpose(p.purpose));
    let readableQuestions = 0;
    let unreviewed = 0;
    let licenceBlocked = 0;
    for (const item of papers) {
      if (!item.paper) continue;
      readableQuestions += item.paper.questions.length;
      const gov = checkPublishReadiness(item.paper.questions);
      unreviewed += gov.unverifiedCount;
      licenceBlocked += gov.licenseBlockedCount;
    }
    const publishedCatalogueCount = catalogue.length;
    const deviceOnlyCount = papers.filter((p) => p.origin === 'device_copy').length;
    return {
      bankCount: bankItems.length,
      readableQuestions,
      unreviewed,
      licenceBlocked,
      publishedCatalogueCount,
      deviceOnlyCount,
      editableCount: papers.filter((p) => p.editable && p.paper && isBankPurpose(p.paper.purpose)).length,
    };
  }, [papers, catalogue]);

  const filteredPapers = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return papers.filter((item) => {
      if (scopeFilter === 'bank' && !isBankPurpose(item.purpose)) return false;
      if (categoryFilter !== 'all' && item.purpose !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (originFilter !== 'all' && item.origin !== originFilter) return false;
      if (needle) {
        const hay = `${item.title} ${item.subject ?? ''} ${item.purpose} ${item.year ?? ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [papers, scopeFilter, categoryFilter, statusFilter, originFilter, search]);

  function openPaperInWorkspace(paperId: string) {
    const item = papers.find((p) => p.paper?.id === paperId || p.catalogue?.id === paperId);
    changeTab('papers');
    if (!item) {
      notify('warning', 'Paper was saved on the server, but is not in this browser’s list yet. Click Refresh to load it.');
      return;
    }
    const isEditableBank =
      item.editable && item.paper && isBankPurpose(item.paper.purpose);
    setActiveView(isEditableBank ? { kind: 'workspace', item } : { kind: 'readonly', item });
  }

  function handleRemoveDeviceCopy(paperId: string) {
    if (!userId) return;
    const next = removeCachedPaper(userId, paperId);
    setCached(next);
    setConfirmRemoveCacheId(null);
    if (activeView && activeView.kind !== 'new' && activeView.item.paper?.id === paperId) {
      setActiveView(null);
    }
    notify('info', 'Removed from this browser only. Nothing was deleted on the server.');
  }

  if (profile.isLoading) {
    return <FullPageLoader label="Checking question bank access…" />;
  }
  if (!allowed) {
    return <Navigate to="/forbidden" replace />;
  }

  /* -------------------- Workspace / read-only views -------------------- */

  if (activeView?.kind === 'workspace') {
    const { item } = activeView;
    if (item.paper) {
      return (
        <div className="space-y-4">
          <Flash message={flash} onDone={() => setFlash(null)} />
          <PaperWorkspace
            key={item.key}
            initialPaper={item.paper}
            origin={item.origin}
            cachedAt={item.cachedAt}
            defaultReviewer={defaultReviewer}
            subjectSuggestions={subjectSuggestions}
            isSaving={saving}
            onSave={async (payload, meta) => {
              setSaving(true);
              try {
                return await onSaveExam(payload, {
                  kind: meta.kind,
                  summary: `Saved “${item.title}” in Question Bank editor`,
                });
              } finally {
                setSaving(false);
              }
            }}
            onClose={() => setActiveView(null)}
            onNotify={notify}
          />
        </div>
      );
    }
  }

  if (activeView?.kind === 'new') {
    return (
      <div className="space-y-4">
        <Flash message={flash} onDone={() => setFlash(null)} />
        <PaperWorkspace
          key={`new_${activeView.overrides.purpose ?? 'default'}_${activeView.overrides.year ?? ''}_${activeView.overrides.title ?? ''}`}
          initialPaper={emptyNewRecord()}
          initialFormOverrides={activeView.overrides}
          origin="server_readable"
          defaultReviewer={defaultReviewer}
          subjectSuggestions={subjectSuggestions}
          isSaving={saving}
          onSave={async (payload, meta) => {
            setSaving(true);
            try {
              return await onSaveExam(payload, {
                kind: meta.kind,
                summary: 'Created paper in Question Bank',
              });
            } finally {
              setSaving(false);
            }
          }}
          onClose={() => setActiveView(null)}
          onNotify={notify}
        />
      </div>
    );
  }

  if (activeView?.kind === 'readonly') {
    return (
      <div className="space-y-4">
        <Flash message={flash} onDone={() => setFlash(null)} />
        <ReadOnlyPaperView
          key={`ro_${activeView.item.key}`}
          item={activeView.item}
          defaultReviewer={defaultReviewer}
          subjectSuggestions={subjectSuggestions}
          isSaving={saving}
          onSaveExam={async (payload, meta) => {
            setSaving(true);
            try {
              return await onSaveExam(payload, meta);
            } finally {
              setSaving(false);
            }
          }}
          onBack={() => setActiveView(null)}
          onOpenWorkspace={(paperId) => openPaperInWorkspace(paperId)}
          onNotify={notify}
        />
      </div>
    );
  }

  /* -------------------- Main tabs -------------------- */

  const loadingPapers = directQuery.isLoading || catalogueQuery.isLoading;

  return (
    <div className="space-y-6">
      <Flash message={flash} onDone={() => setFlash(null)} />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900">
            <Database className="h-6 w-6 text-plum" /> Question bank &amp; import manager
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Build, import, review, and license-check question papers for Practice, WAEC, NECO, JAMB, BECE, NABTEB, GCE, Common Entrance, Post-UTME, Job and Aptitude tests — using the existing live database.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={directQuery.isFetching || catalogueQuery.isFetching}
            onClick={() => {
              void directQuery.refetch();
              void catalogueQuery.refetch();
            }}
          >
            <RefreshCw className={`h-4 w-4 ${directQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button type="button" variant="secondary" onClick={() => changeTab('import')}>
            <Upload className="h-4 w-4" /> Import questions
          </Button>
          <Button type="button" onClick={() => setActiveView({ kind: 'new', overrides: { year: '', purpose: 'PRACTICE' } })}>
            <PlusCircle className="h-4 w-4" /> New paper
          </Button>
        </div>
      </div>

      {/* Governance & candidate-surface notices */}
      <Alert tone="info" title="Where published bank papers appear to candidates">
        Papers saved with status <strong>Published</strong> appear on <strong>Read CBT Test</strong> (<code className="font-mono">/read-cbt-test</code>), where candidates pick category and year and must enter a valid <strong>Practice CBT PIN</strong>. The free demo CBT (<code className="font-mono">/exam?demo=1</code>) is unaffected and does not use year selection. Draft papers are hidden from candidates.
      </Alert>

      {/* Main tab navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'papers', label: 'Papers', icon: Layers },
            { id: 'import', label: 'Import wizard', icon: Upload },
            { id: 'explore', label: 'Cross-paper explorer', icon: BookOpen },
            { id: 'activity', label: 'Recent activity (this browser)', icon: History },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => changeTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
              tab === t.id ? 'bg-plum text-white shadow-sm' : 'bg-white text-slate-600 hover:bg-lilac hover:text-plum'
            }`}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
            {t.id === 'activity' && activity.length > 0 && (
              <span className={`rounded-full px-1.5 text-[10px] ${tab === t.id ? 'bg-white text-plum' : 'bg-slate-100 text-slate-700'}`}>
                {activity.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'papers' && (
        <div className="space-y-5">
          {/* Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Editable papers" value={stats.editableCount} tone="plum" />
            <StatCard label="Questions readable here" value={stats.readableQuestions.toLocaleString()} tone="blue" />
            <StatCard label="Published on Read CBT" value={stats.publishedCatalogueCount} tone="green" />
            <StatCard label="Device-only copies" value={stats.deviceOnlyCount} tone="amber" />
            <StatCard label="Awaiting human review" value={stats.unreviewed} tone="amber" />
            <StatCard label="Licence blocks" value={stats.licenceBlocked} tone="red" />
          </div>

          {directQuery.error && (
            <Alert tone="error" title="Could not load exams table directly">
              {directQuery.error instanceof Error ? directQuery.error.message : 'Direct exams SELECT failed.'}
            </Alert>
          )}
          {catalogueQuery.error && (
            <Alert tone="warning" title="Published candidate catalogue could not be refreshed">
              {catalogueQuery.error instanceof Error ? catalogueQuery.error.message : 'practice_tests() failed.'}
            </Alert>
          )}

          <Collapsible title="How paper visibility works on the existing database (RLS)" subtitle="Why school ADMIN may see device copies or catalogue-only entries" defaultOpen={false}>
            <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
              <li><strong>Live server copies</strong> are returned by a direct SELECT on <code className="font-mono">exams</code>. Live policy <code className="font-mono">exams_read</code> lets school admins read exams tied to their school session or job opening; <code className="font-mono">SUPER_ADMIN</code> reads all exams.</li>
              <li>Practice bank papers saved by <code className="font-mono">admin_save_exam</code> have <code className="font-mono">session_id = NULL</code>. For school <code className="font-mono">ADMIN</code>/<code className="font-mono">EXAM_OFFICER</code>, RLS hides those rows on later direct SELECTs — even though the RPC saved them.</li>
              <li>So every save caches the exact server response in this browser (<strong>Saved on this device</strong>). Those are fully editable, but we ask you to tick an overwrite confirmation first because another admin/browser could also have changed them.</li>
              <li>Published papers you cannot read questions for show as <strong>Catalogue-only · RLS locked</strong>. They are never blind-overwritten. To edit them on another browser, export JSON from the browser that saved them or sign in as <code className="font-mono">SUPER_ADMIN</code>.</li>
              <li><strong>Admission &amp; Recruitment</strong> exams are linked to sessions/vacancies and are managed in <em>Examinations</em> and <em>CBT builder</em>. This manager blocks edits to their purpose or session/vacancy links.</li>
            </ul>
          </Collapsible>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-black text-slate-900">Question papers ({filteredPapers.length} of {papers.length})</h2>
              <div className="flex gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => { setScopeFilter('bank'); setCategoryFilter('all'); }}
                  className={`rounded-lg px-3 py-1.5 ${scopeFilter === 'bank' ? 'bg-plum text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  Bank &amp; practice categories
                </button>
                <button
                  type="button"
                  onClick={() => setScopeFilter('all')}
                  className={`rounded-lg px-3 py-1.5 ${scopeFilter === 'all' ? 'bg-plum text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  All (incl. Admission/Recruitment)
                </button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                <Input className="pl-9" placeholder="Search title or subject…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <select className={SELECT_CLASS} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
                <option value="all">All categories</option>
                {BANK_PURPOSE_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
                {scopeFilter === 'all' && (
                  <>
                    <option value="ADMISSION">Admission CBT (ADMISSION)</option>
                    <option value="RECRUITMENT">Recruitment test (RECRUITMENT)</option>
                  </>
                )}
              </select>
              <select className={SELECT_CLASS} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
                <option value="all">All statuses</option>
                <option value="Draft">Draft</option>
                <option value="Published">Published</option>
                <option value="Closed">Closed</option>
              </select>
              <select className={SELECT_CLASS} value={originFilter} onChange={(e) => setOriginFilter(e.target.value)} aria-label="Filter by source origin">
                <option value="all">All visibility sources</option>
                <option value="server_readable">Live server-readable</option>
                <option value="device_copy">Saved on this device</option>
                <option value="catalogue_locked">Catalogue-only (RLS locked)</option>
              </select>
            </div>

          </Card>

          {loadingPapers ? (
            <Card className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-500">
              <RefreshCw className="h-4 w-4 animate-spin" /> Loading papers…
            </Card>
          ) : filteredPapers.length === 0 ? (
            <Card className="py-12 text-center text-sm text-slate-500">
              <Layers className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="font-semibold text-slate-700">No papers match these filters.</p>
              <p className="mt-1 text-xs">
                Create a new paper or import a CSV/Excel file to start building your question bank.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="paper-card-grid">
              {filteredPapers.map((item) => {
                const bankPaper = Boolean(item.paper && isBankPurpose(item.purpose));
                const isEditableWorkspace = Boolean(item.editable && item.paper && bankPaper);
                const gov = item.paper ? checkPublishReadiness(item.paper.questions) : null;
                const durationMins = item.paper?.duration ?? item.catalogue?.duration ?? null;
                const classLevel = item.paper?.class_level || item.catalogue?.class_level || null;

                return (
                  <article
                    key={item.key}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-plum/40 hover:shadow-md"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                        <OriginBadge origin={item.origin} />
                        {!isBankPurpose(item.purpose) && <Badge tone="slate">Managed in Examinations</Badge>}
                      </div>

                      <div>
                        <h3 className="text-base font-black leading-snug text-slate-900">{item.title}</h3>
                        <p className="mt-1 text-xs text-slate-600">
                          <span className="font-semibold text-slate-700">{item.subject || 'No subject set'}</span>
                          {' · '}
                          {categoryDisplayLabel(item.purpose)} ({item.purpose})
                        </p>
                      </div>

                      <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-50 px-2 py-2.5 text-center">
                        <div>
                          <p className="text-sm font-black text-slate-900">{item.questionCount}</p>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Questions</p>
                        </div>
                        <div>
                          <p className="text-sm font-black text-slate-900">{durationMins ?? '—'}</p>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Minutes</p>
                        </div>
                        <div>
                          <p className="text-sm font-black text-slate-900">{item.year ?? 'All'}</p>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Year</p>
                        </div>
                        <div className="min-w-0" title={classLevel ?? undefined}>
                          <p className="truncate text-xs font-black leading-5 text-slate-900">{classLevel ?? '—'}</p>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Class</p>
                        </div>
                      </div>

                      {(item.origin === 'device_copy' || item.origin === 'catalogue_locked' || (gov && (gov.unverifiedCount > 0 || gov.licenseBlockedCount > 0))) && (
                        <div className="space-y-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
                          {item.origin === 'device_copy' && item.cachedAt && (
                            <p className="flex items-center gap-1.5 text-amber-700">
                              <Clock className="h-3 w-3 shrink-0" /> Cached on this device {formatDateTime(item.cachedAt)}
                            </p>
                          )}
                          {item.origin === 'catalogue_locked' && (
                            <p className="flex items-start gap-1.5 text-slate-500">
                              <Lock className="mt-0.5 h-3 w-3 shrink-0" /> Questions hidden by RLS for your role — never blind-overwritten
                            </p>
                          )}
                          {gov && gov.unverifiedCount > 0 && (
                            <p className="flex items-center gap-1.5 font-semibold text-amber-700">
                              <AlertTriangle className="h-3 w-3 shrink-0" /> {gov.unverifiedCount} question(s) awaiting review
                            </p>
                          )}
                          {gov && gov.licenseBlockedCount > 0 && (
                            <p className="flex items-center gap-1.5 font-semibold text-rose-700">
                              <ShieldCheck className="h-3 w-3 shrink-0" /> {gov.licenseBlockedCount} licence check(s) open
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-4">
                      <div className="border-t border-slate-100 pt-3">
                        {isEditableWorkspace ? (
                          <Button type="button" size="sm" className="w-full" onClick={() => setActiveView({ kind: 'workspace', item })}>
                            <Database className="h-3.5 w-3.5" /> Open editor
                          </Button>
                        ) : (
                          <Button type="button" size="sm" variant="secondary" className="w-full" onClick={() => setActiveView({ kind: 'readonly', item })}>
                            <Eye className="h-3.5 w-3.5" /> View details
                          </Button>
                        )}

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {item.paper && item.paper.questions.length > 0 && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    downloadQuestionsCsv(item.paper?.questions ?? [], `${fileSlug(item.title)}-questions.csv`);
                                  }}
                                >
                                  Export CSV
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    if (item.paper) downloadQuestionsJson(item.paper.questions, `${fileSlug(item.title)}-questions.json`, item.paper.title);
                                  }}
                                >
                                  JSON
                                </Button>
                              </>
                            )}
                          </div>

                          {item.origin === 'device_copy' && item.paper && (
                            confirmRemoveCacheId === item.paper.id ? (
                              <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1">
                                <button
                                  type="button"
                                  className="text-xs font-bold text-rose-700 hover:underline"
                                  onClick={() => handleRemoveDeviceCopy(item.paper?.id ?? '')}
                                >
                                  Remove local copy only
                                </button>
                                <button
                                  type="button"
                                  className="text-xs font-semibold text-slate-500 hover:underline"
                                  onClick={() => setConfirmRemoveCacheId(null)}
                                >
                                  Keep
                                </button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Remove cached copy from this browser only (does not delete on server)"
                                onClick={() => setConfirmRemoveCacheId(item.paper?.id ?? null)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                              </Button>
                            )
                          )}
                        </div>

                        {confirmRemoveCacheId && item.paper && confirmRemoveCacheId === item.paper.id && (
                          <p className="mt-2 text-xs text-amber-800">
                            This only removes the cached copy stored in this browser. The paper on the server is not deleted. If RLS hides it on SELECT, it will then show here as “Catalogue-only” (if Published).
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'import' && (
        <ImportWizard
          papers={papers}
          defaultReviewer={defaultReviewer}
          onSaveExam={onSaveExam}
          onOpenPaper={openPaperInWorkspace}
          onNotify={notify}
        />
      )}

      {tab === 'explore' && (
        <CrossPaperExplorer
          papers={papers}
          onSaveExam={onSaveExam}
          onOpenPaper={openPaperInWorkspace}
          onNotify={notify}
        />
      )}

      {tab === 'activity' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
                <History className="h-5 w-5 text-plum" /> Recent activity in this browser ({activity.length})
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Stored only in this browser’s local storage for your user account — not a server audit log and not visible to other admins or browsers. Use <em>Audit log</em> in the sidebar for the school’s server-side log.
              </p>
            </div>
            {activity.length > 0 && (
              confirmClearLog ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      if (userId) clearActivityLog(userId);
                      setActivity([]);
                      setConfirmClearLog(false);
                    }}
                  >
                    Clear history
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setConfirmClearLog(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button type="button" size="sm" variant="secondary" onClick={() => setConfirmClearLog(true)}>
                  Clear browser history
                </Button>
              )
            )}
          </div>

          {activity.length === 0 ? (
            <p className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-500">
              No saves or imports have been recorded from this browser yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activity.map((a) => (
                <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={a.kind === 'import' ? 'blue' : a.kind === 'copy' ? 'slate' : a.kind === 'review' ? 'green' : 'amber'}>
                        {a.kind.toUpperCase()}
                      </Badge>
                      <span className="text-sm font-semibold text-slate-900">{a.summary}</span>
                    </div>
                    {a.detail && <p className="text-xs text-slate-500">{a.detail}</p>}
                  </div>
                  <span className="text-xs text-slate-400">{formatDateTime(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function fileSlug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'paper';
}

function OriginBadge({ origin }: { origin: PaperViewItem['origin'] }) {
  if (origin === 'server_readable') {
    return (
      <Badge tone="blue">
        <CheckCircle2 className="mr-1 inline h-3 w-3" /> Live server copy
      </Badge>
    );
  }
  if (origin === 'device_copy') {
    return <Badge tone="amber">Saved on this device</Badge>;
  }
  return <Badge tone="slate">Catalogue-only · RLS locked</Badge>;
}

function StatCard({ label, value, tone }: { label: string; value: string | number; tone: 'plum' | 'blue' | 'green' | 'amber' | 'red' }) {
  const valueColor = {
    plum: 'text-plum',
    blue: 'text-blue-700',
    green: 'text-emerald-700',
    amber: 'text-amber-700',
    red: 'text-rose-700',
  }[tone];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className={`text-2xl font-black ${valueColor}`}>{value}</p>
      <p className="mt-1 text-xs font-semibold text-slate-500">{label}</p>
    </div>
  );
}
