import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DEMO_EXAMS } from '@/data/demoExams';
import {
  clearDemoAttempts,
  clearLearningSessions,
  listBookmarks,
  listLearningSessions,
  toggleBookmark,
} from '@/lib/studyStore';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: vi.fn(async (fn: string) => {
      if (fn === 'practice_tests') {
        return {
          data: [
            {
              id: 'real-paper-1',
              title: 'JAMB 2024 Real Paper',
              subject: 'English',
              category: 'JAMB',
              year: 2024,
              class_level: null,
              duration: 45,
              questions: 40,
              attempts: 0,
              best_score: null,
            },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    }),
  },
}));

import LearningPractice from '@/pages/LearningPractice';
import Learning from '@/pages/Learning';

function renderAt(initialEntry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/learning/practice" element={<LearningPractice />} />
          <Route path="/learning" element={<Learning />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  clearDemoAttempts();
  clearLearningSessions();
});

describe('LearningPractice untimed Learning Mode', () => {
  it('shows no feedback before answering, locks & highlights after a wrong pick, and stores key-only records', async () => {
    const exam = DEMO_EXAMS[0]!;
    const q = exam.questions[0]!;
    const key = `${exam.id}:${q.id}`;
    const wrongIdx = (q.answer + 1) % q.options.length;

    renderAt(`/learning/practice?mode=custom&keys=${encodeURIComponent(key)}`);

    expect(await screen.findByText('1 matching questions')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start Learning Mode/i }));

    await screen.findByTestId('learning-practice-running');
    expect(screen.getByText(q.text)).toBeInTheDocument();

    const group = screen.getByRole('group', { name: 'Answer options' });
    let buttons = within(group).getAllByRole('button');
    expect(buttons).toHaveLength(q.options.length);
    for (const b of buttons) {
      expect(b).toBeEnabled();
      expect(b.className).not.toContain('bg-emerald-50');
      expect(b.className).not.toContain('bg-rose-50');
    }
    expect(screen.queryByTestId('instant-feedback')).toBeNull();

    // Wrong pick -> locks all options, reveals correct answer & instant feedback.
    fireEvent.click(buttons[wrongIdx]!);
    await screen.findByTestId('instant-feedback');
    buttons = within(group).getAllByRole('button');
    for (const b of buttons) expect(b).toBeDisabled();
    expect(buttons[q.answer]!.textContent).toContain('Correct');
    expect(buttons[wrongIdx]!.textContent).toContain('Your pick');
    expect(screen.getByTestId('instant-feedback').textContent).toContain(q.options[q.answer]!);

    // Bookmark during running persists bookmark.
    fireEvent.click(screen.getByRole('button', { name: 'Bookmark' }));
    expect(listBookmarks()).toHaveLength(1);
    expect(listBookmarks()[0]!.key).toBe(key);

    // Inline two-step finish (no native confirm dialog).
    fireEvent.click(screen.getByRole('button', { name: /Finish session early/i }));
    fireEvent.click(screen.getByRole('button', { name: /Finish & record/i }));

    await screen.findByTestId('learning-practice-result');
    const sessions = listLearningSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      score: 0,
      total: 1,
      answered: 1,
      questionKeys: [key],
      wrongKeys: [key],
      skippedKeys: [],
    });

    const raw = window.localStorage.getItem('cbt_learning_sessions_v1') ?? '';
    expect(raw).not.toContain('correctOption');
    expect(raw).not.toContain(q.text);

    // Learning Centre reflects real recorded numbers immediately.
    fireEvent.click(screen.getByRole('link', { name: /View Learning Centre/i }));
    const kpis = await screen.findByTestId('learning-kpis');
    expect(kpis.textContent).toContain('0 demo · 1 mode');
    expect(kpis.textContent).toContain('Average per session');
  });

  it('skip advances without revealing feedback and records skippedKeys separately from wrongKeys', async () => {
    const exam = DEMO_EXAMS[0]!;
    const q1 = exam.questions[0]!;
    const q2 = exam.questions[1]!;
    const k1 = `${exam.id}:${q1.id}`;
    const k2 = `${exam.id}:${q2.id}`;

    renderAt(`/learning/practice?mode=custom&keys=${encodeURIComponent(`${k1},${k2}`)}`);

    fireEvent.click(await screen.findByLabelText(/Shuffle question order/i));
    fireEvent.click(screen.getByRole('button', { name: /Start Learning Mode/i }));

    await screen.findByText(q1.text);
    fireEvent.click(screen.getByRole('button', { name: /Skip for now/i }));

    await screen.findByText(q2.text);
    expect(screen.queryByTestId('instant-feedback')).toBeNull();

    // Answer question 2 correctly.
    const group = screen.getByRole('group', { name: 'Answer options' });
    fireEvent.click(within(group).getAllByRole('button')[q2.answer]!);
    expect(await screen.findByText('Correct! Well done.')).toBeInTheDocument();

    // Last question button finishes immediately since at least one answer exists.
    fireEvent.click(screen.getByRole('button', { name: /Finish & view results/i }));

    await screen.findByTestId('learning-practice-result');
    const sessions = listLearningSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      score: 1,
      total: 2,
      answered: 1,
      wrongKeys: [],
      skippedKeys: [k1],
      questionKeys: [k1, k2],
    });
  });

  it('retry deep link preselects Retry incorrect and draws from real unresolved misses', async () => {
    const exam = DEMO_EXAMS[0]!;
    const q = exam.questions[0]!;
    window.localStorage.setItem(
      'cbt_demo_attempts',
      JSON.stringify([
        {
          id: 'seed-1',
          examId: exam.id,
          title: exam.title,
          category: 'WAEC',
          subject: exam.subject,
          score: exam.questions.length - 1,
          total: exam.questions.length,
          answered: exam.questions.length,
          completedAt: new Date().toISOString(),
          wrongQuestionIds: [q.id],
        },
      ]),
    );

    renderAt('/learning/practice?mode=retry');

    const retryCard = await screen.findByRole('button', { name: /Retry incorrect questions/i });
    expect(retryCard).toHaveAttribute('aria-pressed', 'true');
    expect(retryCard.textContent).toContain('1 to retry');
    expect(screen.getByText('1 matching questions')).toBeInTheDocument();
  });
});

describe('Learning Centre bookmarks and paid-paper honesty', () => {
  it('hides bookmark answers until Reveal is clicked and links recommendations to PIN-gated pages', async () => {
    const exam = DEMO_EXAMS[0]!;
    const q = exam.questions[3]!;
    toggleBookmark({
      examId: exam.id,
      questionId: q.id,
      text: q.text,
      options: [...q.options],
      correctOption: q.answer,
      category: 'WAEC',
      subject: exam.subject,
    });

    renderAt('/learning');

    expect(await screen.findByText(q.text)).toBeInTheDocument();
    expect(screen.getByText(/Correct answer hidden/)).toBeInTheDocument();
    expect(screen.queryByText(/Correct answer:/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Reveal answer/i }));
    expect(screen.getByText(/Correct answer:/)).toHaveTextContent(q.options[q.answer]!);

    const openPaid = await screen.findByRole('link', { name: /Open in Read CBT Test/i });
    expect(openPaid).toHaveAttribute('href', '/read-cbt-test');
    expect(screen.getByText(/Practice PIN required/i)).toBeInTheDocument();
  });
});
