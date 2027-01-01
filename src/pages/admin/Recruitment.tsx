import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  ClipboardCheck,
  Eye,
  Save,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Alert, Badge, Button, Card, Collapsible, Field, Input, Spinner } from '@/components/ui';
import { Flash, type FlashMessage } from '@/components/ui/Flash';

interface JobOpening {
  id: string;
  school_id: string;
  title: string;
  department: string | null;
  employment_type: string;
  description: string | null;
  requirements: string | null;
  invitation_message: string | null;
  closes_at: string | null;
  status: string;
  created_at: string;
}

interface Attempt {
  score: number | null;
  total: number | null;
  status: string;
  submitted_at: string | null;
}

interface Applicant {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: string;
  cv_path: string | null;
  interview_at: string | null;
  interview_location: string | null;
  interview_notes: string | null;
  created_at: string;
  exam_attempts: Attempt[] | null;
}

const EMPLOYMENT_TYPES = ['Teaching', 'Non-teaching', 'Administrative'] as const;

const CANDIDATE_STATUSES = [
  'INVITED',
  'TESTED',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFERED',
  'HIRED',
  'REJECTED',
] as const;

const STATUS_LABELS: Record<string, string> = {
  INVITED: 'Invited',
  TESTED: 'Tested',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview',
  OFFERED: 'Offered',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
};

function bestAttempt(applicant: Applicant): Attempt | null {
  const done = (applicant.exam_attempts ?? []).filter((attempt) => attempt.status === 'SUBMITTED');
  if (done.length === 0) return null;
  return done.reduce((best, current) =>
    (current.score ?? 0) > (best.score ?? 0) ? current : best,
  );
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export default function Recruitment() {
  const queryClient = useQueryClient();
  const [flash, setFlash] = useState<FlashMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingJob, setEditingJob] = useState<JobOpening | null>(null);
  const [jobForm, setJobForm] = useState({
    title: '',
    department: '',
    employment_type: 'Teaching',
    description: '',
    requirements: '',
    invitation_message: '',
    closes_at: '',
    status: 'Draft',
  });

  const [selectedJob, setSelectedJob] = useState('');
  const [invite, setInvite] = useState({ full_name: '', email: '', phone: '' });
  const [inviteCv, setInviteCv] = useState<File | null>(null);
  const inviteCvRef = useRef<HTMLInputElement>(null);
  const rowCvRef = useRef<HTMLInputElement>(null);
  const [cvTarget, setCvTarget] = useState<Applicant | null>(null);
  const [cvBusy, setCvBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [interviewTarget, setInterviewTarget] = useState<Applicant | null>(null);
  const [interviewForm, setInterviewForm] = useState({
    at: '',
    location: '',
    notes: '',
  });

  const jobs = useQuery({
    queryKey: ['admin', 'jobs'],
    queryFn: async (): Promise<JobOpening[]> => {
      const { data, error: queryError } = await supabase
        .from('job_openings')
        .select(
          'id, school_id, title, department, employment_type, description, requirements, invitation_message, closes_at, status, created_at',
        )
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      return (data ?? []) as JobOpening[];
    },
  });

  useEffect(() => {
    const first = jobs.data?.[0];
    if (!selectedJob && first) {
      setSelectedJob(first.id);
    }
  }, [jobs.data, selectedJob]);

  useEffect(() => {
    setSelectedIds([]);
    setInterviewTarget(null);
  }, [selectedJob]);

  const applicants = useQuery({
    queryKey: ['admin', 'job-applicants', selectedJob],
    enabled: Boolean(selectedJob),
    queryFn: async (): Promise<Applicant[]> => {
      const { data, error: queryError } = await supabase
        .from('job_applications')
        .select(
          'id, full_name, email, phone, status, cv_path, interview_at, interview_location, interview_notes, created_at, exam_attempts(score, total, status, submitted_at)',
        )
        .eq('job_opening_id', selectedJob)
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      return (data ?? []) as unknown as Applicant[];
    },
  });

  async function uploadCv(file: File, applicationId: string) {
    const job = jobs.data?.find((row) => row.id === selectedJob);
    if (!job) throw new Error('Vacancy not found.');

    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${job.school_id}/${job.id}/${applicationId}/${Date.now()}-${safe}`;

    const { error: uploadError } = await supabase.storage
      .from('job-cvs')
      .upload(path, file, { upsert: true });
    if (uploadError) throw uploadError;

    const { error: rpcError } = await supabase.rpc('admin_set_job_cv', {
      p_id: applicationId,
      p_path: path,
    });
    if (rpcError) throw rpcError;
  }

  async function openCv(path: string) {
    const { data, error: signedError } = await supabase.storage
      .from('job-cvs')
      .createSignedUrl(path, 60 * 10);
    if (signedError || !data?.signedUrl) {
      setError(signedError?.message ?? 'Could not open that CV.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function handleRowCv(file: File) {
    if (!cvTarget) return;
    setCvBusy(true);
    try {
      await uploadCv(file, cvTarget.id);
      setFlash({ tone: 'success', text: `CV uploaded for ${cvTarget.full_name}.` });
      queryClient.invalidateQueries({ queryKey: ['admin', 'job-applicants', selectedJob] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload that CV.');
    } finally {
      setCvBusy(false);
      setCvTarget(null);
      if (rowCvRef.current) rowCvRef.current.value = '';
    }
  }

  const saveJob = useMutation({
    mutationFn: async () => {
      const { error: rpcError } = await supabase.rpc('admin_save_job', {
        p: {
          id: editingJob?.id ?? null,
          title: jobForm.title,
          department: jobForm.department,
          employment_type: jobForm.employment_type,
          description: jobForm.description,
          requirements: jobForm.requirements,
          invitation_message: jobForm.invitation_message,
          closes_at: jobForm.closes_at,
          status: jobForm.status,
        },
      });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      setError(null);
      setFlash({ tone: 'success', text: editingJob ? 'Vacancy updated.' : 'Vacancy created.' });
      setEditingJob(null);
      setJobForm({
        title: '',
        department: '',
        employment_type: 'Teaching',
        description: '',
        requirements: '',
        invitation_message: '',
        closes_at: '',
        status: 'Draft',
      });
      queryClient.invalidateQueries({ queryKey: ['admin', 'jobs'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const deleteJob = useMutation({
    mutationFn: async (id: string) => {
      const { error: rpcError } = await supabase.rpc('admin_delete_job', { p_id: id });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      setFlash({ tone: 'success', text: 'Vacancy deleted.' });
      setSelectedJob('');
      queryClient.invalidateQueries({ queryKey: ['admin', 'jobs'] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const inviteCandidate = useMutation({
    mutationFn: async () => {
      const payload = {
        job_opening_id: selectedJob,
        full_name: invite.full_name.trim(),
        email: invite.email.trim(),
        phone: invite.phone.trim(),
      };

      let emailed = false;
      let emailError: string | null = null;
      let name = payload.full_name;
      let applicationId: string | undefined;

      const { data, error: fnError } = await supabase.functions.invoke(
        'invite-job-candidate',
        { body: payload },
      );

      if (!fnError && data) {
        const result = data as {
          error?: string;
          email_sent?: boolean;
          email_error?: string | null;
          application?: { id: string; full_name: string };
        };
        if (result.error) throw new Error(result.error);
        emailed = Boolean(result.email_sent);
        emailError = result.email_error ?? null;
        name = result.application?.full_name ?? name;
        applicationId = result.application?.id;
      } else {
        // Fallback: still save the candidate even if the email function is down.
        const { data: application, error: rpcError } = await supabase.rpc(
          'admin_invite_job_candidate',
          { p: payload },
        );
        if (rpcError) throw rpcError;
        const saved = application as { id?: string; full_name?: string } | null;
        applicationId = saved?.id;
        name = saved?.full_name ?? name;
        emailError = fnError?.message ?? 'Email could not be sent.';
      }

      let cvError: string | null = null;
      if (inviteCv && applicationId) {
        try {
          await uploadCv(inviteCv, applicationId);
        } catch (err) {
          cvError = err instanceof Error ? err.message : 'CV upload failed.';
        }
      }

      return { emailed, emailError, name, cvError };
    },
    onSuccess: (result) => {
      setError(null);
      const cvNote = result.cvError ? ` CV upload failed: ${result.cvError}` : '';
      setFlash(
        result.emailed
          ? {
              tone: result.cvError ? 'warning' : 'success',
              text: `Invitation emailed to ${result.name}.${cvNote}`,
            }
          : {
              tone: 'warning',
              text: `${result.name} was saved, but the email failed (${result.emailError}).${cvNote} Ask them to sign in at /login with their email.`,
            },
      );
      setInvite({ full_name: '', email: '', phone: '' });
      setInviteCv(null);
      if (inviteCvRef.current) inviteCvRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['admin', 'job-applicants', selectedJob] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const bulkUpdate = useMutation({
    mutationFn: async (status: string) => {
      if (selectedIds.length === 0) return 0;
      const { data, error: rpcError } = await supabase.rpc(
        'admin_bulk_update_job_applications',
        { p_ids: selectedIds, p_status: status },
      );
      if (rpcError) throw rpcError;
      return Number(data ?? 0);
    },
    onSuccess: (count) => {
      setFlash({
        tone: 'success',
        text: `${count} candidate${count === 1 ? '' : 's'} updated.`,
      });
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ['admin', 'job-applicants', selectedJob] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const scheduleInterview = useMutation({
    mutationFn: async () => {
      if (!interviewTarget) throw new Error('No candidate selected.');
      if (!interviewForm.at) throw new Error('Choose the interview date and time.');

      const { error: rpcError } = await supabase.rpc('admin_schedule_job_interview', {
        p_id: interviewTarget.id,
        p_at: new Date(interviewForm.at).toISOString(),
        p_location: interviewForm.location,
        p_notes: interviewForm.notes,
      });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      setFlash({ tone: 'success', text: 'Interview scheduled.' });
      setInterviewTarget(null);
      setInterviewForm({ at: '', location: '', notes: '' });
      queryClient.invalidateQueries({ queryKey: ['admin', 'job-applicants', selectedJob] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error: rpcError } = await supabase.rpc('admin_update_job_application', {
        p_id: id,
        p_status: status,
      });
      if (rpcError) throw rpcError;
    },
    onSuccess: () => {
      setFlash({ tone: 'success', text: 'Candidate updated.' });
      queryClient.invalidateQueries({ queryKey: ['admin', 'job-applicants', selectedJob] });
    },
    onError: (err: Error) => setError(err.message),
  });

  function startEdit(job: JobOpening) {
    setEditingJob(job);
    setJobForm({
      title: job.title,
      department: job.department ?? '',
      employment_type: job.employment_type,
      description: job.description ?? '',
      requirements: job.requirements ?? '',
      invitation_message: job.invitation_message ?? '',
      closes_at: job.closes_at ?? '',
      status: job.status,
    });
  }

  function toggleAll() {
    const rows = applicants.data ?? [];
    if (selectedIds.length === rows.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rows.map((row) => row.id));
    }
  }

  function startInterview(applicant: Applicant) {
    setInterviewTarget(applicant);
    setInterviewForm({
      at: applicant.interview_at ? toLocalInput(applicant.interview_at) : '',
      location: applicant.interview_location ?? '',
      notes: applicant.interview_notes ?? '',
    });
  }

  if (jobs.isLoading) {
    return (
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <Spinner /> Loading recruitment…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Flash message={flash} onDone={() => setFlash(null)} />

      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight text-plum">
          <Briefcase className="h-6 w-6" /> Recruitment
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Create a vacancy, invite candidates by email, then attach a CBT paper to it.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {editingJob ? `Edit vacancy: ${editingJob.title}` : 'New vacancy'}
            </h2>
            <p className="text-xs text-slate-400">Open a vacancy before inviting candidates.</p>
          </div>
          <Link
            to="/admin/cbt"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-plum hover:underline"
          >
            <ClipboardCheck className="h-4 w-4" /> Create a recruitment test
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Job title" htmlFor="job-title">
            <Input
              id="job-title"
              value={jobForm.title}
              onChange={(event) => setJobForm({ ...jobForm, title: event.target.value })}
              placeholder="Subject Teacher — Mathematics"
            />
          </Field>
          <Field label="Department" htmlFor="job-department">
            <Input
              id="job-department"
              value={jobForm.department}
              onChange={(event) => setJobForm({ ...jobForm, department: event.target.value })}
              placeholder="Science"
            />
          </Field>
          <Field label="Type" htmlFor="job-type">
            <select
              id="job-type"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={jobForm.employment_type}
              onChange={(event) =>
                setJobForm({ ...jobForm, employment_type: event.target.value })
              }
            >
              {EMPLOYMENT_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </Field>
          <Field label="Closes" htmlFor="job-closes">
            <Input
              id="job-closes"
              type="date"
              value={jobForm.closes_at}
              onChange={(event) => setJobForm({ ...jobForm, closes_at: event.target.value })}
            />
          </Field>
          <Field label="Status" htmlFor="job-status">
            <select
              id="job-status"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={jobForm.status}
              onChange={(event) => setJobForm({ ...jobForm, status: event.target.value })}
            >
              {['Draft', 'Open', 'Closed'].map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Description" htmlFor="job-description">
          <textarea
            id="job-description"
            rows={2}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            value={jobForm.description}
            onChange={(event) => setJobForm({ ...jobForm, description: event.target.value })}
            placeholder="What the role involves."
          />
        </Field>
        <Field label="Requirements" htmlFor="job-requirements">
          <textarea
            id="job-requirements"
            rows={2}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            value={jobForm.requirements}
            onChange={(event) => setJobForm({ ...jobForm, requirements: event.target.value })}
            placeholder="Qualifications and experience."
          />
        </Field>
        <Field
          label="Invitation message (optional)"
          htmlFor="job-invitation"
          hint="Included at the top of the invitation email sent to candidates."
        >
          <textarea
            id="job-invitation"
            rows={3}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
            value={jobForm.invitation_message}
            onChange={(event) =>
              setJobForm({ ...jobForm, invitation_message: event.target.value })
            }
            placeholder="Thank you for your interest in joining our school. We would like you to complete a short computer-based assessment."
          />
        </Field>

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => saveJob.mutate()} loading={saveJob.isPending}>
            <Save className="h-4 w-4" /> {editingJob ? 'Save vacancy' : 'Create vacancy'}
          </Button>
          {editingJob && (
            <Button
              variant="ghost"
              onClick={() => {
                setEditingJob(null);
                setJobForm({
                  title: '',
                  department: '',
                  employment_type: 'Teaching',
                  description: '',
                  requirements: '',
                  invitation_message: '',
                  closes_at: '',
                  status: 'Draft',
                });
              }}
            >
              Cancel
            </Button>
          )}
        </div>

        {jobs.data && jobs.data.length > 0 && (
          <Collapsible
            title={`Vacancies (${jobs.data.length})`}
            subtitle="Card view ? expand to select, edit, or delete vacancies"
            defaultOpen={false}
          >
            <div data-testid="recruitment-jobs-card-grid" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {jobs.data.map((job) => (
                <article key={job.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedJob(job.id)}
                        className={`text-left text-sm font-black ${
                          selectedJob === job.id ? 'text-plum' : 'text-slate-900 hover:text-plum'
                        }`}
                      >
                        {job.title}
                      </button>
                      <p className="mt-0.5 text-xs text-slate-400">{job.department ?? '-'}</p>
                    </div>
                    <Badge
                      tone={
                        job.status === 'Open'
                          ? 'green'
                          : job.status === 'Closed'
                            ? 'amber'
                            : 'slate'
                      }
                    >
                      {job.status}
                    </Badge>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="font-semibold text-slate-400">Type</dt>
                      <dd className="mt-0.5 text-slate-700">{job.employment_type}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-400">Closes</dt>
                      <dd className="mt-0.5 text-slate-700">{job.closes_at ?? '-'}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => startEdit(job)}
                      className="text-xs font-bold text-plum hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        confirm(`Delete ${job.title} and its candidates?`) &&
                        deleteJob.mutate(job.id)
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </Collapsible>
        )}
      </Card>

      <Card className="space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Candidates</h2>
          <p className="text-xs text-slate-400">
            Invite by email; the candidate signs in with that email and sees the test.
          </p>
        </div>

        {jobs.data && jobs.data.length > 0 ? (
          <>
            <div className="grid gap-4 sm:grid-cols-[1fr_2fr] sm:items-end">
              <Field label="Vacancy" htmlFor="candidate-job">
                <select
                  id="candidate-job"
                  className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  value={selectedJob}
                  onChange={(event) => setSelectedJob(event.target.value)}
                >
                  {jobs.data.map((job) => (
                    <option key={job.id} value={job.id}>
                      {job.title}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="text-xs text-slate-400">
                Tip: attach a recruitment test under <strong>Examinations → CBT builder</strong>.
              </p>
            </div>

            <div className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-3">
              <Field label="Full name" htmlFor="invite-name">
                <Input
                  id="invite-name"
                  value={invite.full_name}
                  onChange={(event) => setInvite({ ...invite, full_name: event.target.value })}
                  placeholder="Adeola Okafor"
                />
              </Field>
              <Field label="Email" htmlFor="invite-email">
                <Input
                  id="invite-email"
                  type="email"
                  value={invite.email}
                  onChange={(event) => setInvite({ ...invite, email: event.target.value })}
                  placeholder="candidate@example.com"
                />
              </Field>
              <Field label="Phone" htmlFor="invite-phone">
                <Input
                  id="invite-phone"
                  value={invite.phone}
                  onChange={(event) => setInvite({ ...invite, phone: event.target.value })}
                  placeholder="0803 000 0000"
                />
              </Field>
              <Field
                label="CV (optional)"
                htmlFor="invite-cv"
                hint="PDF or Word document, up to 10 MB."
              >
                <input
                  ref={inviteCvRef}
                  id="invite-cv"
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(event) => setInviteCv(event.target.files?.[0] ?? null)}
                  className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-plum/10 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-plum"
                />
              </Field>
              <div className="sm:col-span-3">
                <Button
                  onClick={() => inviteCandidate.mutate()}
                  loading={inviteCandidate.isPending}
                  disabled={!invite.full_name.trim() || !invite.email.trim()}
                >
                  <UserPlus className="h-4 w-4" /> Invite candidate
                </Button>
              </div>
            </div>

            {applicants.isLoading ? (
              <div className="flex items-center gap-3 text-sm text-slate-500">
                <Spinner /> Loading candidates…
              </div>
            ) : (applicants.data ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                No candidates yet for this vacancy.
              </p>
            ) : (
              <>
                <input
                  ref={rowCvRef}
                  type="file"
                  accept=".pdf,.doc,.docx"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleRowCv(file);
                    event.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      aria-label="Select all candidates"
                      checked={
                        (applicants.data ?? []).length > 0 &&
                        selectedIds.length === (applicants.data ?? []).length
                      }
                      onChange={toggleAll}
                    />
                    Select all ({(applicants.data ?? []).length})
                  </label>
                  <span className="text-xs text-slate-400">{selectedIds.length} selected</span>
                </div>

                {selectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-plum/30 bg-plum/5 px-4 py-2">
                    <span className="text-sm font-bold text-plum">
                      {selectedIds.length} selected
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => bulkUpdate.mutate('SHORTLISTED')}
                        loading={bulkUpdate.isPending}
                      >
                        Shortlist
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => bulkUpdate.mutate('REJECTED')}
                        loading={bulkUpdate.isPending}
                      >
                        Reject
                      </Button>
                      <Button variant="ghost" onClick={() => setSelectedIds([])}>
                        Clear
                      </Button>
                    </div>
                  </div>
                )}

                <div data-testid="recruitment-candidates-card-grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {(applicants.data ?? []).map((applicant) => {
                    const attempt = bestAttempt(applicant);
                    return (
                      <article key={applicant.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <label className="flex min-w-0 items-start gap-3">
                            <input
                              type="checkbox"
                              aria-label={`Select ${applicant.full_name}`}
                              checked={selectedIds.includes(applicant.id)}
                              onChange={(event) =>
                                setSelectedIds((prev) =>
                                  event.target.checked
                                    ? [...prev, applicant.id]
                                    : prev.filter((id) => id !== applicant.id),
                                )
                              }
                              className="mt-1"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-black text-slate-900">{applicant.full_name}</p>
                              <p className="truncate text-xs text-slate-400">{applicant.email}</p>
                              {applicant.phone && <p className="truncate text-xs text-slate-400">{applicant.phone}</p>}
                              <p className="mt-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                                Invited {new Date(applicant.created_at).toLocaleDateString()}
                              </p>
                            </div>
                          </label>
                          <div className="shrink-0 text-right">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Test</p>
                            {attempt ? (
                              <p className="font-bold tabular-nums text-plum">
                                {attempt.score ?? 0} / {attempt.total ?? 0}
                              </p>
                            ) : (
                              <p className="text-xs text-slate-400">Not taken</p>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 space-y-3">
                          <label className="block">
                            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Stage</span>
                            <select
                              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold"
                              value={applicant.status}
                              onChange={(event) =>
                                updateStatus.mutate({
                                  id: applicant.id,
                                  status: event.target.value,
                                })
                              }
                            >
                              {CANDIDATE_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                  {STATUS_LABELS[status]}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Interview</p>
                            <button
                              type="button"
                              onClick={() => startInterview(applicant)}
                              className="mt-1 text-left text-xs font-bold text-plum hover:underline"
                            >
                              {applicant.interview_at ? (
                                <>
                                  {new Date(applicant.interview_at).toLocaleString([], {
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  })}
                                  <span className="block text-[10px] font-medium text-slate-400">
                                    {applicant.interview_location ?? 'No location'}
                                  </span>
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock className="h-3.5 w-3.5" /> Schedule
                                </span>
                              )}
                            </button>
                          </div>

                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">CV</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              {applicant.cv_path ? (
                                <button
                                  type="button"
                                  onClick={() => void openCv(applicant.cv_path as string)}
                                  className="inline-flex items-center gap-1 font-bold text-plum hover:underline"
                                >
                                  <Eye className="h-3.5 w-3.5" /> View
                                </button>
                              ) : (
                                <span className="text-slate-400">No CV</span>
                              )}
                              <button
                                type="button"
                                disabled={cvBusy}
                                onClick={() => {
                                  setCvTarget(applicant);
                                  rowCvRef.current?.click();
                                }}
                                className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-plum hover:underline disabled:opacity-50"
                              >
                                <Upload className="h-3.5 w-3.5" />
                                {applicant.cv_path ? 'Replace' : 'Upload'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {interviewTarget && (
                  <div className="space-y-3 rounded-xl border border-plum/30 bg-plum/5 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        Interview — {interviewTarget.full_name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setInterviewTarget(null)}
                        className="text-xs font-bold text-slate-500 hover:text-slate-900"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Date and time" htmlFor="interview-at">
                        <Input
                          id="interview-at"
                          type="datetime-local"
                          value={interviewForm.at}
                          onChange={(event) =>
                            setInterviewForm({ ...interviewForm, at: event.target.value })
                          }
                        />
                      </Field>
                      <Field label="Location or meeting link" htmlFor="interview-location">
                        <Input
                          id="interview-location"
                          value={interviewForm.location}
                          onChange={(event) =>
                            setInterviewForm({ ...interviewForm, location: event.target.value })
                          }
                          placeholder="Main campus, board room"
                        />
                      </Field>
                    </div>
                    <Field label="Notes" htmlFor="interview-notes">
                      <textarea
                        id="interview-notes"
                        rows={2}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        value={interviewForm.notes}
                        onChange={(event) =>
                          setInterviewForm({ ...interviewForm, notes: event.target.value })
                        }
                        placeholder="Panel, documents to bring, lesson topic…"
                      />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() => scheduleInterview.mutate()}
                        loading={scheduleInterview.isPending}
                        disabled={!interviewForm.at}
                      >
                        <Save className="h-4 w-4" /> Save interview
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setInterviewTarget(null);
                          setInterviewForm({ at: '', location: '', notes: '' });
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-500">
            Create a vacancy first, then you can invite candidates.
          </p>
        )}
      </Card>
    </div>
  );
}
