import { useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, KeyRound, Loader2, Upload } from 'lucide-react';
import PaystackPop from '@paystack/inline-js';
import { supabase } from '@/lib/supabase';
import { functionErrorMessage } from '@/lib/functionError';
import { usePaystackPublicKey } from '@/hooks/usePaystack';
import { useAuth } from '@/auth/context';
import { useProfile } from '@/auth/useProfile';
import { STAFF_ROLES } from '@/auth/role';
import { useCurrentSession, useSchoolContext, useSettings } from '@/hooks/usePortal';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/cn';
import { NIGERIAN_STATES, getLGAsForState } from '@/utils/nigerianLocations';
import {
  ADMISSION_GROUPS,
  DECLARATION_GROUPS,
  FAMILY_GROUPS,
  PERSONAL_GROUPS,
  SCHOOL_GROUPS,
  type FieldDef,
  type FieldGroup,
} from './fields';

const STEPS = ['Personal', 'Family', 'School', 'Declaration'];

type Values = Record<string, string>;

const RELIGIONS = [
  'Christianity',
  'Islam',
  'Traditional religion',
  'Other',
];

type Centre = { id: string; name: string; address: string | null };

function renderField(
  field: FieldDef,
  values: Values,
  setValue: (key: string, value: string) => void,
  centres: Centre[],
) {
  const common = {
    id: field.key,
    value: values[field.key] ?? '',
    required: field.required,
    placeholder: field.placeholder,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setValue(field.key, e.target.value),
  };

  let control: ReactNode;

  if (field.key === 'state_of_origin') {
    control = (
      <select
        id={field.key}
        className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
        value={values.state_of_origin ?? ''}
        onChange={(event) => {
          setValue('state_of_origin', event.target.value);
          setValue('lga', '');
        }}
      >
        <option value="">Select state…</option>
        {NIGERIAN_STATES.map((state) => (
          <option key={state} value={state}>
            {state}
          </option>
        ))}
      </select>
    );
  } else if (field.key === 'lga') {
    const options = getLGAsForState(values.state_of_origin ?? '');
    control = (
      <select
        id={field.key}
        className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm disabled:bg-slate-50 disabled:text-slate-400"
        value={values.lga ?? ''}
        disabled={!values.state_of_origin}
        onChange={(event) => setValue('lga', event.target.value)}
      >
        <option value="">
          {values.state_of_origin ? 'Select local government…' : 'Choose a state first'}
        </option>
        {options.map((lga) => (
          <option key={lga} value={lga}>
            {lga}
          </option>
        ))}
      </select>
    );
  } else if (field.key === 'religion') {
    control = (
      <>
        <Input {...common} list="religion-options" autoComplete="off" />
        <datalist id="religion-options">
          {RELIGIONS.map((religion) => (
            <option key={religion} value={religion} />
          ))}
        </datalist>
      </>
    );
  } else if (field.key === 'exam_centre') {
    control = (
      <select
        id={field.key}
        className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
        value={values.exam_centre ?? ''}
        onChange={(event) => setValue('exam_centre', event.target.value)}
      >
        <option value="">{centres.length ? 'Select a centre…' : 'No centres published yet'}</option>
        {centres.map((centre) => (
          <option key={centre.id} value={centre.name}>
            {centre.name}
            {centre.address ? ` — ${centre.address}` : ''}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'select') {
    control = (
      <select
        {...common}
        className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
      >
        <option value="">Select…</option>
        {field.options?.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'textarea') {
    control = (
      <textarea
        {...common}
        rows={3}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
      />
    );
  } else {
    control = <Input {...common} type={field.type ?? 'text'} />;
  }

  return (
    <div key={field.key} className={field.span === 2 ? 'sm:col-span-2' : undefined}>
      <Field label={field.label} htmlFor={field.key} hint={field.hint}>
        {control}
      </Field>
    </div>
  );
}

function Group({ group, values, setValue, centres }: {
  group: FieldGroup;
  values: Values;
  setValue: (key: string, value: string) => void;
  centres: Centre[];
}) {
  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-base font-bold text-slate-900">{group.title}</h2>
        {group.description && (
          <p className="mt-1 text-sm leading-relaxed text-slate-500">{group.description}</p>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {group.fields.map((field) => renderField(field, values, setValue, centres))}
      </div>
    </Card>
  );
}

export default function Apply() {
  const navigate = useNavigate();
  const { session: authSession } = useAuth();
  const profile = useProfile();
  const { portal, session } = useCurrentSession();
  const settings = useSettings();
  const [search] = useSearchParams();
  const paystack = usePaystackPublicKey(search.get('school'));
  const context = useSchoolContext(search.get('school'));

  const [step, setStep] = useState(0);
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<'idle' | 'checking' | 'ok'>('idle');
  const [values, setValues] = useState<Values>({
    nationality: 'Nigerian',
  });
  const [languages, setLanguages] = useState([
    { language: 'English', fluent: 'yes' },
    { language: '', fluent: 'yes' },
  ]);
  const [schools, setSchools] = useState([{ school: '', start: '', end: '' }]);
  const [passport, setPassport] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setValue = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }));

  const price = Number(session.data?.pin_price ?? 0);

  const admissionsOpen = Boolean(portal.data?.admissions_open) && session.data?.status === 'OPEN';

  const centres = useQuery({
    queryKey: ['exam-centres', session.data?.id],
    enabled: Boolean(session.data?.id),
    queryFn: async (): Promise<Centre[]> => {
      const { data, error: queryError } = await supabase
        .from('exam_centres')
        .select('id, name, address')
        .eq('session_id', session.data!.id)
        .eq('is_active', true)
        .order('name');
      if (queryError) throw queryError;
      return (data ?? []) as Centre[];
    },
  });

  const groups = useMemo(
    () => [
      [...ADMISSION_GROUPS, ...PERSONAL_GROUPS],
      FAMILY_GROUPS,
      SCHOOL_GROUPS,
      DECLARATION_GROUPS,
    ],
    [],
  );

  async function buyPin() {
    if (!authSession?.user.email || !session.data) return;
    setBuyError(null);
    setBuying(true);

    const publicKey = paystack.data ?? '';
    if (!publicKey) {
      setBuyError('Paystack is not configured for this build.');
      setBuying(false);
      return;
    }

    const reference = `PIN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const popup = new PaystackPop();

    popup.newTransaction({
      key: publicKey,
      email: authSession.user.email,
      amount: Math.round(price * 100),
      reference,
      onSuccess: async (transaction: { reference: string }) => {
        try {
          const { data, error: fnError } = await supabase.functions.invoke('verify-pin-payment', {
            body: { reference: transaction.reference, school_slug: search.get('school') || null },
          });

          const code = (data as { code?: string } | null)?.code;
          if (fnError || !code) {
            throw new Error(
              await functionErrorMessage(
                fnError,
                data,
                'We could not verify that payment. Contact the school if you were debited.',
              ),
            );
          }

          setPin(code);
          setBuying(false);
        } catch (err) {
          setBuyError(err instanceof Error ? err.message : 'Could not issue your PIN.');
          setBuying(false);
        }
      },
      onCancel: () => {
        setBuying(false);
        setBuyError('Payment cancelled.');
      },
    });
  }

  async function checkPin(event: FormEvent) {
    event.preventDefault();
    setPinState('checking');
    setError(null);

    const { data, error: rpcError } = await supabase.rpc('check_pin', { p_code: pin.trim() });
    if (rpcError) {
      setPinState('idle');
      setError(rpcError.message);
      return;
    }
    if (!data) {
      setPinState('idle');
      setError('That PIN is not valid, has been used, or belongs to someone else.');
      return;
    }
    setPinState('ok');
  }

  async function uploadPassport(): Promise<string | null> {
    if (!passport || !authSession) return null;
    const extension = passport.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const path = `${authSession.user.id}/passport-${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from('applicant-documents')
      .upload(path, passport, { upsert: true });
    if (uploadError) throw uploadError;
    return path;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const passportPath = await uploadPassport();

      const payload = {
        ...values,
        passport_path: passportPath,
        languages: languages.filter((l) => l.language.trim()),
        previous_schools: schools.filter((s) => s.school.trim()),
      };

      const { data, error: rpcError } = await supabase.rpc('submit_application', {
        p_code: pin.trim(),
        p: payload,
        p_school_slug: search.get('school') || null,
      });

      if (rpcError) {
        setError(rpcError.message);
        setBusy(false);
        return;
      }

      const result = data as { application_no: string; application_id: string };

      // Fire-and-forget: email the applicant a copy of what they submitted.
      supabase.functions
        .invoke('send-application-copy', { body: { application_id: result.application_id } })
        .catch(() => {
          /* The application is saved; the copy can be resent from the admin side. */
        });

      navigate(`/slip/${encodeURIComponent(result.application_no)}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
      setBusy(false);
    }
  }

  if (!authSession) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Card className="text-center">
          <KeyRound className="mx-auto h-8 w-8 text-plum" />
          <h1 className="mt-3 text-lg font-black text-slate-900">Sign in to apply</h1>
          <p className="mt-2 text-sm text-slate-500">
            We use your email to create your application account. No password needed.
          </p>
          <Link
            to="/login?next=/apply"
            className="mt-5 inline-flex h-11 items-center rounded-lg bg-plum px-6 text-sm font-bold text-white"
          >
            Continue to sign in
          </Link>
        </Card>
      </div>
    );
  }

  if (profile.data && STAFF_ROLES.includes(profile.data.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Card className="text-center">
          <KeyRound className="mx-auto h-8 w-8 text-plum" />
          <h1 className="mt-3 text-lg font-black text-slate-900">You are signed in as staff</h1>
          <p className="mt-2 text-sm text-slate-500">
            {authSession.user.email} has the {profile.data.role.replace('_', ' ')} role. Applications
            must be submitted from a separate applicant account so the records stay clean.
          </p>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.assign('/login?next=/apply');
            }}
            className="mt-5 inline-flex h-11 items-center rounded-lg bg-plum px-6 text-sm font-bold text-white"
          >
            Sign out and continue as an applicant
          </button>
          <p className="mt-4 text-xs text-slate-400">
            Or open this page in a private window with the applicant&apos;s email.
          </p>
        </Card>
      </div>
    );
  }

  if (!admissionsOpen) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Alert tone="info" title="Admissions are closed">
          The {session.data?.name ?? 'current'} admission window is not open. Please check back
          later or contact the school.
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <div>
            <p className="flex items-center gap-2 text-sm font-bold text-plum">
              {context.data?.logo_url && (
                <img src={context.data.logo_url} alt="" className="h-7 w-7 object-contain" />
              )}
              {context.data?.name ?? settings.data?.school_name ?? 'CBT Master Panel'}
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {session.data?.name} application
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link to="/dashboard" className="text-sm font-semibold text-slate-500 hover:text-plum">
              Exit
            </Link>
          </div>        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        {error && (
          <div className="mb-5">
            <Alert tone="error">{error}</Alert>
          </div>
        )}

        {pinState !== 'ok' ? (
          <Card className="mx-auto max-w-md">
            <h1 className="text-lg font-black text-slate-900">Enter your registration PIN</h1>
            <p className="mt-1 text-sm text-slate-500">
              Your PIN was issued by the school or purchased from the portal. It can be used
              once.
            </p>
            <form onSubmit={checkPin} className="mt-5 space-y-4">
              <Field label="Registration PIN" htmlFor="pin">
                <Input
                  id="pin"
                  required
                  autoComplete="off"
                  placeholder="LARXXXXX"
                  className="text-center text-lg font-bold tracking-[0.25em] uppercase"
                  value={pin}
                  onChange={(event) => setPin(event.target.value.toUpperCase())}
                />
              </Field>
              <Button type="submit" className="w-full" loading={pinState === 'checking'}>
                Continue
              </Button>
            </form>
            <p className="mt-4 text-center text-xs text-slate-400">
              Signed in as {authSession.user.email}
            </p>

            {price > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-5 text-center">
                <p className="text-sm text-slate-500">Don&apos;t have a PIN yet?</p>
                <p className="mt-1 text-xl font-black text-plum">
                  {new Intl.NumberFormat('en-NG', {
                    style: 'currency',
                    currency: 'NGN',
                    maximumFractionDigits: 0,
                  }).format(price)}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-3 w-full"
                  loading={buying}
                  onClick={buyPin}
                >
                  Buy a PIN with Paystack
                </Button>
                {buyError && <p className="mt-2 text-xs font-medium text-rose-600">{buyError}</p>}
              </div>
            )}
          </Card>
        ) : (
          <form onSubmit={submit} className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              {STEPS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStep(index)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-bold',
                    index === step
                      ? 'bg-plum text-white'
                      : index < step
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-500',
                  )}
                >
                  {index + 1}. {label}
                </button>
              ))}
              <Badge tone="green">PIN verified</Badge>
            </div>

            {groups[step]?.map((group) => (
              <Group
                key={group.title}
                group={group}
                values={values}
                setValue={setValue}
                centres={centres.data ?? []}
              />
            ))}

            {step === 0 && (
              <Card className="space-y-4">
                <h2 className="text-base font-bold text-slate-900">Languages spoken</h2>
                {languages.map((row, index) => (
                  <div key={index} className="grid gap-3 sm:grid-cols-[1fr_140px]">
                    <Input
                      placeholder="Language"
                      value={row.language}
                      onChange={(event) =>
                        setLanguages((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, language: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <select
                      className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                      value={row.fluent}
                      onChange={(event) =>
                        setLanguages((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, fluent: event.target.value } : item,
                          ),
                        )
                      }
                    >
                      <option value="yes">Fluent</option>
                      <option value="no">Not fluent</option>
                    </select>
                  </div>
                ))}
                <button
                  type="button"
                  className="text-xs font-bold text-plum"
                  onClick={() => setLanguages((prev) => [...prev, { language: '', fluent: 'yes' }])}
                >
                  + Add another language
                </button>
              </Card>
            )}

            {step === 0 && (
              <Card className="space-y-4">
                <h2 className="text-base font-bold text-slate-900">Previous schools attended</h2>
                {schools.map((row, index) => (
                  <div key={index} className="grid gap-3 sm:grid-cols-3">
                    <Input
                      placeholder="School name"
                      value={row.school}
                      onChange={(event) =>
                        setSchools((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, school: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      placeholder="Start (year)"
                      value={row.start}
                      onChange={(event) =>
                        setSchools((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, start: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      placeholder="End (year)"
                      value={row.end}
                      onChange={(event) =>
                        setSchools((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, end: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="text-xs font-bold text-plum"
                  onClick={() =>
                    setSchools((prev) => [...prev, { school: '', start: '', end: '' }])
                  }
                >
                  + Add another school
                </button>
              </Card>
            )}

            {step === 0 && (
              <Card className="space-y-3">
                <h2 className="text-base font-bold text-slate-900">Passport photograph</h2>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500">
                  <Upload className="h-5 w-5" />
                  <span>{passport?.name ?? 'Choose a recent passport photograph (JPG/PNG)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(event) => setPassport(event.target.files?.[0] ?? null)}
                  />
                </label>
              </Card>
            )}

            <div className="flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                disabled={step === 0}
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </Button>

              {step < STEPS.length - 1 ? (
                <Button type="button" onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="submit" loading={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Submit application
                </Button>
              )}
            </div>

            {profile.data && (
              <p className="text-center text-xs text-slate-400">
                Submitting as {profile.data.full_name ?? authSession.user.email}
              </p>
            )}
          </form>
        )}
      </main>
    </div>
  );
}
