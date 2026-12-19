import { useState } from 'react';
import { Copy, Download, KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Button, Card, Field, Input } from '@/components/ui';

export default function Pins() {
  const [count, setCount] = useState(50);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function generate() {
    setBusy(true);
    setError(null);
    setCodes([]);

    const { data, error: rpcError } = await supabase.rpc('admin_create_pin_batch', {
      p_count: count,
    });

    setBusy(false);

    if (rpcError) {
      setError(rpcError.message);
      return;
    }

    const rows = (data ?? []) as { code: string }[];
    setCodes(rows.map((row) => row.code));
  }

  function copyAll() {
    navigator.clipboard.writeText(codes.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  function downloadCsv() {
    const blob = new Blob([`code\n${codes.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cbt-master-pins-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
            <div>
        <h1 className="text-2xl font-black tracking-tight text-plum">Registration PINs</h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate a batch for the current session. Codes are shown once — only the hash is stored.
        </p>
        <p className="mt-2 text-sm text-slate-500">
          For <span className="font-semibold text-slate-700">Practice CBT (real past questions)</span> PIN/token price, set it in{' '}
          <a href="/admin/sessions" className="font-semibold text-plum hover:underline">Admin → Sessions</a> (PIN / token price).
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="flex flex-wrap items-end gap-4">
        <div className="w-40">
          <Field label="How many?" htmlFor="pin-count">
            <Input
              id="pin-count"
              type="number"
              min={1}
              max={500}
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
            />
          </Field>
        </div>
        <Button onClick={generate} loading={busy}>
          <KeyRound className="h-4 w-4" /> Generate batch
        </Button>
      </Card>

      {codes.length > 0 && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-bold text-slate-900">{codes.length} PINs generated</p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={copyAll}>
                <Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy all'}
              </Button>
              <Button variant="secondary" size="sm" onClick={downloadCsv}>
                <Download className="h-4 w-4" /> CSV
              </Button>
            </div>
          </div>

          <div className="grid gap-2 rounded-lg bg-slate-50 p-4 font-mono text-sm sm:grid-cols-3">
            {codes.map((code) => (
              <span key={code} className="rounded bg-white px-2 py-1 text-center font-bold tracking-wider">
                {code}
              </span>
            ))}
          </div>

          <Alert tone="warning" title="Save these now">
            This is the only time the plaintext codes exist. Closing this page loses them.
          </Alert>
        </Card>
      )}
    </div>
  );
}
