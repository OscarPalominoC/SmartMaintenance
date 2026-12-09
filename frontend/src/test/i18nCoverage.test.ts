/**
 * C-22: the UI is fully bilingual. Both catalogs have the same keys and placeholders,
 * no page renders literal text, and dates and numbers follow the active language.
 */
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '../lib/i18n';
import es from '../lib/i18n/locales/es.json';
import en from '../lib/i18n/locales/en.json';
import { formatDate, formatDateTime, formatNumber, formatPercent, formatTime } from '../lib/utils/formatters';

type Catalog = { [key: string]: string | string[] | Catalog };

const flatten = (catalog: Catalog, prefix = ''): Record<string, string> =>
  Object.entries(catalog).reduce<Record<string, string>>((all, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') return { ...all, [path]: value };
    if (Array.isArray(value))
      return {
        ...all,
        ...Object.fromEntries(value.map((v, i) => [`${path}.${i}`, v])),
      };
    return { ...all, ...flatten(value, path) };
  }, {});

const ES = flatten(es as unknown as Catalog);
const EN = flatten(en as unknown as Catalog);
const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort();

afterEach(async () => {
  await i18n.changeLanguage('es');
});

describe('translation catalogs', () => {
  it('have exactly the same keys', () => {
    expect(Object.keys(ES).filter((k) => !(k in EN))).toEqual([]);
    expect(Object.keys(EN).filter((k) => !(k in ES))).toEqual([]);
  });

  it('have no empty texts', () => {
    expect(
      Object.entries(ES)
        .filter(([, v]) => !v.trim())
        .map(([k]) => k),
    ).toEqual([]);
    expect(
      Object.entries(EN)
        .filter(([, v]) => !v.trim())
        .map(([k]) => k),
    ).toEqual([]);
  });

  it('use the same placeholders in both languages', () => {
    const mismatched = Object.keys(ES).filter(
      (k) => k in EN && placeholders(ES[k]).join() !== placeholders(EN[k]).join(),
    );
    expect(mismatched).toEqual([]);
  });
});

describe('pages', () => {
  // Same rule as validar_frontend_react.py (I18N-TXT-004): literal text between JSX tags.
  // `(?<!=)` skips TypeScript arrows such as `=> Promise<void>`.
  const LITERAL = /(?<!=)>\s*[A-Za-zÁÉÍÓÚÑáéíóúñ¿¡][A-Za-zÁÉÍÓÚÑáéíóúñ0-9 ,.:;¿?¡!'()-]{3,}\s*</i;
  // A value followed by words inside one element: `>{reports.length} reportes generados<` (C-24).
  const EXPRESSION_THEN_LITERAL = />\{[^{}]+\}\s+[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}[^<{}]*</;
  const sources = import.meta.glob(['../features/**/*.tsx', '../components/**/*.tsx', '../app/**/*.tsx'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;

  it('render no literal text: every visible string goes through t()', () => {
    const offenders = Object.entries(sources).flatMap(([file, source]) =>
      source
        .split('\n')
        .map((line, index) => ({ line: line.trim(), index }))
        .filter(({ line }) => !line.startsWith('//') && !line.startsWith('*') && !line.startsWith('/*'))
        .filter(({ line }) => LITERAL.test(line) || EXPRESSION_THEN_LITERAL.test(line))
        .map(({ line, index }) => `${file.replace('../', '')}:${index + 1}  ${line}`),
    );
    expect(offenders).toEqual([]);
  });

  // A JSX line that is only words ("Cancelar", "Nuevo Colaborador"), not an import or a key.
  const TEXT_LINE = /^[A-ZÁÉÍÓÚÑ¿¡][\wÁÉÍÓÚÑáéíóúñ ,.:¿?¡!()/%-]*$/;
  // Words followed by an expression ("Directorio de Usuarios ({users.length})"), C-23.
  // An expression followed by words ("{reports.length} reportes generados"), C-24.
  const EXPRESSION_THEN_TEXT = /^\{[^{}]+\} [a-záéíóúñ]{3,}(?: [a-záéíóúñ]+)*$/;
  const TEXT_WITH_EXPRESSION = /^[A-ZÁÉÍÓÚÑ¿¡][a-záéíóúñ]+(?: [\wÁÉÍÓÚÑáéíóúñ]+)+:? \(?\{/;
  it('have no loose text lines inside JSX', () => {
    const offenders = Object.entries(sources).flatMap(([file, source]) => {
      const lines = source.split('\n').map((l) => l.trim());
      return lines.flatMap((line, index) => {
        if (!(TEXT_LINE.test(line) || TEXT_WITH_EXPRESSION.test(line) || EXPRESSION_THEN_TEXT.test(line)) || line.endsWith(',')) return [];
        const next = lines.slice(index + 1).find((l) => l) ?? '';
        if (next.startsWith('} from')) return []; // last name of an import list
        return [`${file.replace('../', '')}:${index + 1}  ${line}`];
      });
    });
    expect(offenders).toEqual([]);
  });

  // Visible strings in attributes, toasts and `t('key') || 'fallback'` (dead: t returns the key).
  const CODE_LITERALS = [
    /\b(?:success|toastError|info|warning)\(\s*'[^']*[a-záéíóúñ]{3}/,
    /\|\|\s*'[A-ZÁÉÍÓÚ¿¡][^']{3,}'/,
    /\b(?:title|placeholder|label|aria-label|helperText)="[A-ZÁÉÍÓÚ¿¡][^"]{2,}"/,
    // A sentence picked by a ternary, built in a template, or a literal t() default.
    /\?\s*'[A-ZÁÉÍÓÚ¿¡][a-záéíóúñ]+[^']*'\s*:/,
    /:\s*'[A-ZÁÉÍÓÚ¿¡][a-záéíóúñ]+ [a-záéíóúñ][^']*'/,
    /`[A-ZÁÉÍÓÚ¿¡][a-záéíóúñ]+ [^`]*\$\{/,
    /\bdefaultValue:\s*['`]/,
  ];
  // The Help Center keeps its own bilingual texts and picks them with `isEn ? en : es`.
  const BILINGUAL_FOLDER = '../features/help/';
  it('pass visible strings in attributes and toasts through t()', () => {
    const offenders = Object.entries(sources)
      .filter(([file]) => !file.startsWith(BILINGUAL_FOLDER))
      .flatMap(([file, source]) =>
        source
          .split('\n')
          .map((line, index) => ({ line: line.trim(), index }))
          .filter(({ line }) => !line.startsWith('//') && !line.startsWith('*'))
          .filter(({ line }) => CODE_LITERALS.some((re) => re.test(line)))
          .map(({ line, index }) => `${file.replace('../', '')}:${index + 1}  ${line}`),
      );
    expect(offenders).toEqual([]);
  });
});

describe('every key used in the code exists', () => {
  const all = import.meta.glob(['../**/*.tsx', '../**/*.ts', '!../test/**'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  it('in both catalogs', () => {
    const missing = Object.entries(all).flatMap(([file, source]) =>
      [...source.matchAll(/\bt\(\s*'([\w.]+)'/g)]
        .map((m) => m[1])
        // `.0`: a list (returnObjects); `_other`: a plural (i18next picks _one/_other by count).
        .filter((key) => key.includes('.') && !(key in ES) && !(`${key}.0` in ES) && !(`${key}_other` in ES))
        .map((key) => `${file}: ${key}`),
    );
    expect([...new Set(missing)]).toEqual([]);
  });
});

describe('formatters follow the active language', () => {
  it('are the only place that formats dates and numbers', () => {
    const code = import.meta.glob(['../**/*.tsx', '../**/*.ts', '!../test/**', '!../lib/utils/formatters.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const offenders = Object.entries(code).flatMap(([file, source]) =>
      source
        .split('\n')
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => /\.toLocale(?:Date|Time)?String\(|\bIntl\./.test(line))
        .map(({ line, index }) => `${file}:${index + 1}  ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it('times', async () => {
    await i18n.changeLanguage('en');
    expect(formatTime('2027-01-08T15:30:00')).toMatch(/03:30\sPM/);
    await i18n.changeLanguage('es');
    expect(formatTime('2027-01-08T15:30:00')).toMatch(/15:30|3:30\sp/);
  });

  it('dates', async () => {
    await i18n.changeLanguage('en');
    expect(formatDate('2027-01-08')).toMatch(/Jan/);
    expect(formatDateTime('2027-01-08T15:30:00Z')).toMatch(/Jan/);
    await i18n.changeLanguage('es');
    expect(formatDate('2027-01-08')).toMatch(/ene/);
  });

  it('numbers and percentages', async () => {
    await i18n.changeLanguage('en');
    expect(formatNumber(1234.5)).toBe('1,234.5');
    expect(formatPercent(0.973)).toBe('97.3%');
    await i18n.changeLanguage('es');
    expect(formatNumber(1234.5)).toBe('1.234,5');
    expect(formatNumber(12345.5)).toBe('12.345,5');
  });

  it('an explicit language wins over the active one', () => {
    expect(formatDate('2027-01-08', 'en')).toMatch(/Jan/);
  });
});
