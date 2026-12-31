import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/lib/supabase', () => {
  function chain(result: () => unknown) {
    const obj: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(result()).then(resolve, reject),
    };
    for (const method of ['select', 'order', 'eq', 'limit']) obj[method] = () => obj;
    return obj;
  }

  const purposes = ['WAEC', 'NECO', 'JAMB', 'BECE', 'NABTEB', 'GCE', 'COMMON_ENTRANCE', 'POST_UTME', 'JOB'];
  const exams = purposes.flatMap((purpose, pIndex) =>
    [1, 2].map((copy) => ({
      id: `exam-${pIndex}-${copy}`,
      title: `${purpose} Paper ${copy}`,
      subject: `${purpose} General`,
      purpose,
      year: 2025,
      job_opening_id: null,
      class_level: null,
      duration: 30,
      total_marks: 100,
      pass_mark: 50,
      questions: Array.from({ length: 12 }, (_, i) => ({
        id: `q-${pIndex}-${copy}-${i}`,
        text: `Question ${i + 1}`,
        options: ['A', 'B', 'C', 'D'],
        correctOption: 0,
      })),
      status: 'Published',
    })),
  );

  return {
    supabase: {
      from: (table: string) =>
        chain(() => ({ data: table === 'exams' ? exams : [], error: null })),
      rpc: vi.fn(async () => ({ data: null, error: null })),
    },
  };
});

import CbtBuilder from '@/pages/admin/CbtBuilder';

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CbtBuilder />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('CBT builder collapsible card layouts', () => {
  it('replaces the 18-row exams table with a collapsed card grid, paginated 9 at a time with search/status filters', async () => {
    const { container } = renderPage();

    const toggle = await screen.findByRole('button', { name: /Saved exams \(18\)/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('table')).toBeNull();
    expect(screen.queryByTestId('cbt-exam-card-grid')).toBeNull();

    fireEvent.click(toggle);
    const grid = await screen.findByTestId('cbt-exam-card-grid');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(grid.className).toContain('grid-cols-1');
    expect(grid.className).toContain('sm:grid-cols-2');
    expect(grid.className).toContain('xl:grid-cols-3');
    expect(within(grid).getAllByRole('article')).toHaveLength(9);

    fireEvent.click(screen.getByRole('button', { name: /Show 9 more \(9 of 18\)/ }));
    expect(within(grid).getAllByRole('article')).toHaveLength(18);
    expect(screen.queryByRole('button', { name: /Show .* more/ })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText(/Search title, subject or category/i), {
      target: { value: 'NECO' },
    });
    expect(within(grid).getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('Showing 2 of 2')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Filter saved exams by status/i), {
      target: { value: 'Draft' },
    });
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByText('No saved exams match this filter.')).toBeInTheDocument();

    // Collapsing hides the whole card grid again.
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('cbt-exam-card-grid')).toBeNull();
  });

  it('renders question editors as collapsible cards with Remove always reachable', async () => {
    renderPage();
    await screen.findByRole('button', { name: /Saved exams \(18\)/ });

    fireEvent.click(screen.getByRole('button', { name: /Add question/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add question/i }));

    expect(screen.getAllByPlaceholderText('Question text')).toHaveLength(2);
    const headers = screen.getAllByRole('button', { name: /Question \d/ });
    expect(headers).toHaveLength(2);

    fireEvent.click(headers[0]!);
    expect(headers[0]!).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByPlaceholderText('Question text')).toHaveLength(1);
    expect(headers[0]!.textContent).toContain('Untitled question');
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(2);

    fireEvent.click(headers[0]!);
    expect(headers[0]!).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByPlaceholderText('Question text')).toHaveLength(2);
  });
});
