import { useEffect, useState } from 'react';
import { Copy, Download, KeyRound, LockKeyhole, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Button, Card, Field, Input } from '@/components/ui';

export default function Pins() {
  const [count, setCount] = useState(50);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [practicePrice, setPracticePrice] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const [priceNotice, setPriceNotice] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadPrice() {
      const { data, error: loadError } = await supabase
        .from('settings')
        .select('practice_pin_price')
        .eq('id', 1)
        .maybeSingle();
      if (cancelled) return;
      if (loadError) {
        setPriceError(loadError.message);
        return;
      }
      const value = (data as { practice_pin_price?: number } | null)?.practice_pin_price;
      if (value !== undefined && value !== null) setPracticePrice(String(value));
    }
    loadPrice();
    return () => {
      cancelled = true;
    };
  }, []);

  async function savePracticePrice() {
    setPriceError(null);
    setPriceNotice(null);

    const value = Number(practicePrice);
    if (!Number.isFinite(value) || value < 0) {
      setPriceError('Enter a valid price in Naira (0 or more).');
      return;
    }

    setSavingPrice(true);
    const { error: rpcError } = await supabase.rpc('admin_set_practice_pin_price', {
      p_price: value,
    });
    setSavingPrice(false);

    if (rpcError) {
      setPriceError(rpcError.message);
      return;
    }

    setPriceNotice(`Practice CBT PIN/token price saved: ₦${value.toLocaleString('en-NG')}.`);
  }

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
        <h1 className="text-2xl font-black tracking-tight text-plum">PINs &amp; tokens</h1>
        <p className="mt-1 text-sm text-slate-500">
          Admission PINs and Practice CBT PINs are issued separately. Set each price in its own
          place.
        </p>
      </div>

      {/* Practice CBT PIN / token price — separate from the admission PIN price */}
      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-plum/10 text-plum">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Practice CBT PIN / token price</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Used on the Practice CBT page. This is collected by <span className="font-semibold">Practice CBT</span>,
              separately from the admission PINs below. A PIN/token is generated and issued instantly
              after a successful payment.
            </p>
          </div>
        </div>

        {priceError && <Alert tone="error">{priceError}</Alert>}
        {priceNotice && <Alert tone="success">{priceNotice}</Alert>}

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <Field label="Practice PIN / token price (₦)" htmlFor="practice-pin-price">
              <Input
                id="practice-pin-price"
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                value={practicePrice}
                onChange={(event) => setPracticePrice(event.target.value)}
                placeholder="e.g. 1000"
              />
            </Field>
          </div>
          <Button onClick={savePracticePrice} loading={savingPrice}>
            <Save className="h-4 w-4" /> Save price
          </Button>
        </div>
      </Card>

      {/* Admission registration PIN batch */}
      <Card className="space-y-4">
        <div>
          <p className="text-sm font-bold text-slate-900">Admission registration PINs</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Generate a batch of admission PINs for the current session. Codes are shown once — only
            the hash is stored. The admission PIN price is set on{' '}
            <a href="/admin/sessions" className="font-semibold text-plum hover:underline">
              Admin → Sessions
            </a>
            .
          </p>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <div className="flex flex-wrap items-end gap-3">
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
        </div>

        {codes.length > 0 && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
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
                <span
                  key={code}
                  className="rounded bg-white px-2 py-1 text-center font-bold tracking-wider"
                >
                  {code}
                </span>
              ))}
            </div>

            <Alert tone="warning" title="Save these now">
              This is the only time the plaintext codes exist. Closing this page loses them.
            </Alert>
          </div>
        )}
      </Card>
    </div>
  );
}
