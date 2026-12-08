import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Button, Card, Field, Input } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface Result {
  state: 'PUBLISHED' | 'UNPUBLISHED';
  name: string;
  application_no: string;
  exam_no: string;
  class: string;
  scores: { subject: string; score: number; max: number }[];
  total: number | null;
  cutoff: number | null;
  outcome: string;
}

export default function Results() {
  const [examNo, setExamNo] = useState('');
  const [dob, setDob] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function lookup(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    setResult(null);

    const { data, error: rpcError } = await supabase.rpc('public_result', {
      p_exam_no: examNo.trim(),
      p_dob: dob,
    });

    setBusy(false);

    if (rpcError) {
      setError('Could not check that result. Please try again.');
      return;
    }
    if (!data) {
      setError('No application matches that examination number and date of birth.');
      return;
    }

    const payload = data as Result;
    if (payload.state !== 'PUBLISHED' || !Array.isArray(payload.scores)) {
      setNotice(
        'Your result has not been published yet. It will appear here as soon as the school releases it.',
      );
      return;
    }

    setResult(payload);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <img src="/brand/cbt-logo.png" alt="CBT Master Panel logo" className="h-10 w-10 object-contain" />
            <span className="text-sm font-bold text-plum">CBT Master Panel</span>
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link to="/" className="text-sm font-semibold text-slate-500 hover:text-plum">
              Home
            </Link>
          </div>        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-black tracking-tight text-plum">Check your result</h1>
        <p className="mt-1 text-sm text-slate-500">
          Enter your examination number and date of birth exactly as submitted.
        </p>

        <Card className="mt-6">
          <form onSubmit={lookup} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Examination number" htmlFor="exam-no">
              <Input
                id="exam-no"
                required
                placeholder="EX/2026/00001"
                value={examNo}
                onChange={(event) => setExamNo(event.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Date of birth" htmlFor="dob">
              <Input
                id="dob"
                type="date"
                required
                value={dob}
                onChange={(event) => setDob(event.target.value)}
              />
            </Field>
            <Button type="submit" loading={busy}>
              <Search className="h-4 w-4" /> Check
            </Button>
          </form>

          {error && (
            <div className="mt-4">
              <Alert tone="error">{error}</Alert>
            </div>
          )}

          {notice && (
            <div className="mt-4">
              <Alert tone="info">{notice}</Alert>
            </div>
          )}
        </Card>

        {result && (
          <Card className="mt-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  {result.exam_no} · {result.class}
                </p>
                <h2 className="mt-1 text-xl font-black text-slate-900">{result.name}</h2>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  result.outcome === 'SUCCESSFUL'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {result.outcome?.replace('_', ' ') ?? 'Pending'}
              </span>
            </div>

            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 text-left font-bold">Subject</th>
                  <th className="px-3 py-2 text-right font-bold">Score</th>
                  <th className="px-3 py-2 text-right font-bold">Out of</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.scores.map((row) => (
                  <tr key={row.subject}>
                    <td className="px-3 py-2 text-slate-700">{row.subject}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{row.score}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-400">{row.max}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200">
                  <td className="px-3 py-2 font-bold text-slate-900">Total</td>
                  <td className="px-3 py-2 text-right font-black tabular-nums text-plum">
                    {result.total ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-slate-400">
                    cut-off {result.cutoff ?? '—'}
                  </td>
                </tr>
              </tfoot>
            </table>

            <p className="text-xs leading-relaxed text-slate-400">
              This is an unofficial copy. The school&apos;s admission office remains the
              authoritative source.
            </p>
          </Card>
        )}
      </main>
    </div>
  );
}
