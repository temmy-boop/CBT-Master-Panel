import { useState } from 'react';
import { Download, FileJson, Lock, PlusCircle, Search } from 'lucide-react';
import { Alert, Badge, Button, Card, Input } from '@/components/ui';
import type { PaperRecord, PaperViewItem } from '@/lib/questionBankStore';
import {
  categoryDisplayLabel,
  downloadQuestionsCsv,
  downloadQuestionsJson,
  questionSourceTone,
  sourceLabel,
  statusTone,
  verificationLabel,
  verificationTone,
} from './shared';
import { PaperWorkspace } from './Workspace';

export function ReadOnlyPaperView({
  item,
  defaultReviewer,
  subjectSuggestions,
  isSaving,
  onSaveExam,
  onBack,
  onOpenWorkspace,
  onNotify,
}: {
  item: PaperViewItem;
  defaultReviewer: string;
  subjectSuggestions: string[];
  isSaving: boolean;
  onSaveExam: (
    payload: Record<string, unknown>,
    meta: { kind: 'save'; summary: string; detail?: string },
  ) => Promise<PaperRecord>;
  onBack: () => void;
  onOpenWorkspace: (paperId: string) => void;
  onNotify: (tone: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}) {
  const [companionMode, setCompanionMode] = useState(false);
  const [search, setSearch] = useState('');

  if (companionMode) {
    const c = item.catalogue;
    const seed: PaperRecord = {
      id: '',
      title: `${item.title} (new companion paper)`,
      subject: item.subject ?? '',
      purpose: ['ADMISSION', 'RECRUITMENT'].includes(item.purpose) ? 'GENERIC' : item.purpose || 'PRACTICE',
      year: item.year,
      job_opening_id: null,
      class_level: c?.class_level ?? '',
      duration: c?.duration || 45,
      total_marks: 100,
      pass_mark: 50,
      questions: [],
      status: 'Draft',
      session_id: null,
    };
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
          Creating a separate new paper pre-filled from “{item.title}”. The original paper is not modified.
        </div>
        <PaperWorkspace
          key={`companion_${item.key}`}
          initialPaper={seed}
          initialFormOverrides={{
            title: seed.title,
            subject: seed.subject ?? '',
            purpose: seed.purpose,
            year: seed.year ? String(seed.year) : '',
            class_level: seed.class_level ?? '',
            duration: String(seed.duration || 45),
          }}
          origin="server_readable"
          defaultReviewer={defaultReviewer}
          subjectSuggestions={subjectSuggestions}
          isSaving={isSaving}
          onSave={async (payload, meta) => {
            const saved = await onSaveExam(payload, { kind: 'save', summary: `Created companion paper “${seed.title}”`, detail: meta.kind });
            onOpenWorkspace(saved.id);
            return saved;
          }}
          onClose={() => setCompanionMode(false)}
          onNotify={onNotify}
        />
      </div>
    );
  }

  const paper = item.paper;
  const filteredQuestions = (paper?.questions ?? []).filter((q) => {
    if (!search.trim()) return true;
    const n = search.trim().toLowerCase();
    return `${q.text} ${q.topic ?? ''} ${q.options.join(' ')}`.toLowerCase().includes(n);
  });

  const isCatalogueLocked = item.origin === 'catalogue_locked';
  const isSessionManaged = item.purpose === 'ADMISSION' || item.purpose === 'RECRUITMENT';

  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="text-sm font-bold text-plum hover:underline">
        ← Back to question papers
      </button>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black text-slate-900">{item.title}</h2>
              <Badge tone={statusTone(item.status)}>{item.status}</Badge>
              {isCatalogueLocked && <Badge tone="amber">Catalogue-only · RLS locked</Badge>}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {item.subject || 'No subject'} · {categoryDisplayLabel(item.purpose)}
              {item.year ? ` · ${item.year}` : ' · General (no year)'} · {item.questionCount} question(s)
              {item.paper?.duration ? ` · ${item.paper.duration} mins` : item.catalogue?.duration ? ` · ${item.catalogue.duration} mins` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {paper && paper.questions.length > 0 && (
              <>
                <Button type="button" size="sm" variant="secondary" onClick={() => downloadQuestionsCsv(paper.questions, `${slug(item.title)}-questions.csv`)}>
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => downloadQuestionsJson(paper.questions, `${slug(item.title)}-questions.json`, item.title)}>
                  <FileJson className="h-3.5 w-3.5" /> Export JSON backup
                </Button>
              </>
            )}
            <Button type="button" size="sm" onClick={() => setCompanionMode(true)}>
              <PlusCircle className="h-4 w-4" /> Create new paper in this category
            </Button>
          </div>
        </div>

        {isCatalogueLocked && (
          <Alert tone="warning" title="Why can’t I edit this published paper directly as school ADMIN?">
            <div className="space-y-2 text-xs leading-relaxed">
              <p>
                This paper is published in the candidate catalogue (<code className="font-mono">practice_tests()</code>), so we can see its title and question count. However, its questions have an empty <code className="font-mono">session_id</code> and are hidden from your role by the live database row-level security policy (<code className="font-mono">exams_read</code>). Only <code className="font-mono">SUPER_ADMIN</code> or users linked through a session/job opening can SELECT them directly.
              </p>
              <p className="font-bold">
                To protect students, this screen never blind-overwrites a paper whose existing questions it cannot read — saving without them would wipe those questions from the live catalogue.
              </p>
              <ul className="list-disc space-y-1 pl-5">
                <li><strong>Use the original browser:</strong> open this page on the computer/browser where the paper was created or last imported — its “Saved on this device” copy appears here ready to edit.</li>
                <li><strong>Move it to another browser safely:</strong> on the browser where you can open it, click <em>Export JSON</em>, then on this computer go to <em>Import questions</em> → upload that JSON → save into a new paper (or update via SUPER_ADMIN).</li>
                <li><strong>Super administrator:</strong> signing in as <code className="font-mono">SUPER_ADMIN</code> bypasses <code className="font-mono">exams_read</code> so every paper’s questions can be read and edited directly.</li>
                <li><strong>Permanent database-level fix:</strong> requires an additive RLS/RPC migration, which is currently on hold under the Stage 0 NO-GO gate until backup/PITR and staging restoration are approved.</li>
              </ul>
            </div>
          </Alert>
        )}

        {isSessionManaged && paper && (
          <Alert tone="info" title="Admission / Recruitment paper — read-only here">
            This paper is linked to a school session or job vacancy. To keep its session, class, and vacancy links intact, question edits for Admission and Recruitment tests are done in <strong>CBT builder</strong> and <strong>Examinations</strong>. You can view questions and export a backup below, or copy selected questions via the Cross-paper explorer.
          </Alert>
        )}

        {paper && (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-700">
                <Lock className="mr-1 inline h-3.5 w-3.5 text-slate-400" /> Read-only question preview ({paper.questions.length})
              </p>
              <div className="relative w-72">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <Input className="h-10 pl-8 text-xs" placeholder="Filter questions…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>
            {paper.questions.length === 0 ? (
              <p className="text-xs text-slate-500">This paper currently contains 0 questions.</p>
            ) : (
              <div className="space-y-2.5">
                {filteredQuestions.slice(0, 100).map((q, i) => (
                  <div key={`${q.id}_${i}`} className="rounded-xl border border-slate-200 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-slate-500">#{i + 1} {q.topic ? `· ${q.topic}` : ''}</span>
                      <div className="flex gap-1.5">
                        <Badge tone={questionSourceTone(q.sourceType)}>{sourceLabel(q.sourceType)}</Badge>
                        <Badge tone={verificationTone(q.verificationStatus, Boolean(q.sourceType))}>{verificationLabel(q.verificationStatus, Boolean(q.sourceType))}</Badge>
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-slate-900">{q.text}</p>
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                      {q.options.map((opt, oi) => (
                        <div key={oi} className={`rounded px-2 py-1 ${oi === q.correctOption ? 'bg-emerald-50 font-semibold text-emerald-800' : 'text-slate-600'}`}>
                          {String.fromCharCode(65 + oi)}. {opt} {oi === q.correctOption ? '✓' : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {filteredQuestions.length > 100 && <p className="text-center text-xs text-slate-500">Showing first 100 matches — use search to narrow down.</p>}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'paper';
}
