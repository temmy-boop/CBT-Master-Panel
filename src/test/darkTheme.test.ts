import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

describe('Dark mode contrast remaps', () => {
  it('keeps light-mode muted labels and electric eyebrows at WCAG AA contrast', () => {
    expect(css).toContain('.text-slate-400 { color: #64748b; }');
    expect(css).toContain('.text-slate-500 { color: #475569; }');
    expect(css).toContain('.text-electric { color: #075fd6; }');
  });

  it('remaps translucent white headers and mobile bottom bars to dark surfaces', () => {
    expect(css).toContain('.dark .bg-white\\/95');
    expect(css).toContain('.dark .bg-white\\/90');
  });

  it('keeps secondary labels legible on dark cards', () => {
    expect(css).toContain('.dark .text-slate-400 { color: #94a3b8 !important; }');
    expect(css).toContain('.dark .text-electric { color: #4DA3FF !important; }');
    expect(css).toContain('.dark .text-amber-950,');
    expect(css).toContain('color: #fcd34d !important;');
  });

  it('keeps dark-on-tinted feedback and checklist states visible in night mode', () => {
    expect(css).toContain('.dark .text-emerald-900,');
    expect(css).toContain('.dark .text-amber-950,');
    expect(css).toContain('.dark .text-rose-600 { color: #fda4af !important; }');
    expect(css).toContain('.dark .text-blue-600 { color: #93c5fd !important; }');
  });

  it('remaps pale translucent sub-cards and gradient stops so night-mode text is not hidden', () => {
    expect(css).toContain('.dark .bg-slate-50\\/70');
    expect(css).toContain('.dark .bg-emerald-50\\/60');
    expect(css).toContain('.dark .bg-lilac,');
    expect(css).toContain('.dark .from-white {');
    expect(css).toContain('.dark .to-amber-50\\/40');
    expect(css).toContain('.dark .to-white');
  });

  it('keeps sky role badges and pale slate pills legible in both modes', () => {
    expect(css).toContain('.dark .bg-sky-100');
    expect(css).toContain('.dark .text-sky-700');
    expect(css).toContain('.dark .bg-sky-50');
    expect(css).toContain('.dark .border-sky-200');
  });

  it('keeps gold CTA labels and white-card navy text readable in dark mode', () => {
    expect(css).toContain('.dark .bg-gold,');
    expect(css).toContain('color: #0A1F5C !important;');
    expect(css).toContain('.dark .text-\\[\\#10245F\\] { color: #9DBBFF !important; }');
  });
});
