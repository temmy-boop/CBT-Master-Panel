import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

describe('Dark mode contrast remaps', () => {
  it('keeps light-mode muted labels and electric eyebrows at WCAG AA contrast', () => {
    expect(css).toContain('.text-slate-400 { color: #64748b; }');
    expect(css).toContain('.text-electric { color: #075fd6; }');
  });

  it('remaps translucent white headers and mobile bottom bars to dark surfaces', () => {
    expect(css).toContain('.dark .bg-white\\/95');
    expect(css).toContain('.dark .bg-white\\/90');
  });

  it('keeps secondary labels legible on dark cards', () => {
    expect(css).toContain('.dark .text-slate-400 { color: #94a3b8 !important; }');
    expect(css).toContain('.dark .text-electric { color: #4DA3FF !important; }');
    expect(css).toContain('.dark .text-amber-700 { color: #fcd34d !important; }');
  });

  it('keeps gold CTA labels and white-card navy text readable in dark mode', () => {
    expect(css).toContain('.dark .bg-gold,');
    expect(css).toContain('color: #0A1F5C !important;');
    expect(css).toContain('.dark .text-\\[\\#10245F\\] { color: #9DBBFF !important; }');
  });
});
