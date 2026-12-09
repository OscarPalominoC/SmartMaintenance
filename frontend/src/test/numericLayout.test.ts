/**
 * C-23: numbers line up and tables fit a 360 px screen.
 * - Every table scrolls horizontally inside its own container (never the whole page).
 * - Table figures and KPI values use tabular numerals, so columns and counters do not jitter.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest serves CSS imports empty: read the stylesheet from disk.
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf-8');

const sources = import.meta.glob(['../features/**/*.tsx', '../components/**/*.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('C-23: numeric layout', () => {
  it('every table scrolls inside an overflow-x-auto container', () => {
    const offenders = Object.entries(sources).flatMap(([file, source]) => {
      const lines = source.split('\n');
      return lines.flatMap((line, index) => {
        if (!line.includes('<table')) return [];
        const before = lines.slice(Math.max(0, index - 4), index).join('\n');
        return before.includes('overflow-x-auto') ? [] : [`${file}:${index + 1}`];
      });
    });
    expect(offenders).toEqual([]);
  });

  it('tables use tabular numerals (base style)', () => {
    expect(css).toMatch(/table\s*\{[^}]*tabular-nums/);
  });

  it('KPI values in dashboards and reports use tabular numerals', () => {
    const KPI = /text-(?:2xl|3xl|4xl)[^"]*font-(?:bold|black)|font-(?:bold|black)[^"]*text-(?:2xl|3xl|4xl)/;
    const offenders = Object.entries(sources)
      .filter(([file]) => /features\/(dashboard|reports)\//.test(file))
      .flatMap(([file, source]) =>
        source.split('\n').flatMap((line, index) =>
          KPI.test(line) && !/<h[1-3]\b/.test(line) && !line.includes('tabular-nums') ? [`${file}:${index + 1}`] : [],
        ),
      );
    expect(offenders).toEqual([]);
  });
});
