/**
 * Final review: statuses, priorities, urgencies and signature types were shown as raw
 * codes (IN_REVIEW, HIGH, SUPERVISOR) in the dashboard, tables and detail panels.
 * Every enum value now goes through the catalog, in both languages.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { enumLabel } from '../lib/utils/formatters';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

const VALUES = [
  // EquipmentStatus, WorkOrderStatus, CalendarStatus, IncidentStatus
  'ACTIVE', 'MAINTENANCE', 'OUT_OF_SERVICE', 'DECOMMISSIONED',
  'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED',
  'PENDING', 'OVERDUE', 'CLOSED',
  // Priority, Urgency, Criticality
  'LOW', 'MEDIUM', 'HIGH', 'CRITICAL',
  // SignatureType
  'TECHNICIAN', 'SUPERVISOR', 'CLIENT',
];

afterEach(async () => {
  vi.restoreAllMocks();
  await i18n.changeLanguage('es');
});

describe('enumLabel', () => {
  it.each(['es', 'en'])('translates every enum value in %s', async (lang) => {
    await i18n.changeLanguage(lang);
    for (const value of VALUES) {
      const label = enumLabel(value);
      expect(label, value).not.toBe(value);
      expect(label, value).not.toMatch(/^common\./);
    }
  });

  it('follows the active language and tolerates empty or unknown values', async () => {
    expect(enumLabel('IN_REVIEW')).toBe('En revisión');
    await i18n.changeLanguage('en');
    expect(enumLabel('IN_REVIEW')).toBe('In review');
    expect(enumLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
    expect(enumLabel(null)).toBe('');
  });
});

describe('no page renders a raw enum code', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : path.endsWith('.tsx') ? [path] : [];
    });

  it('features and components wrap status, priority, urgency and type in enumLabel', () => {
    const root = join(__dirname, '..');
    const offenders = [...files(join(root, 'features')), ...files(join(root, 'components'))].flatMap((file) =>
      readFileSync(file, 'utf-8')
        .split('\n')
        .map((line, i) => ({ line, at: `${file.slice(root.length + 1)}:${i + 1}` }))
        .filter(({ line }) => /^\s*\{\s*[\w.]+\.(status|priority|urgency|criticality|type)\s*\}\s*$/.test(line))
        .map(({ at }) => at),
    );
    expect(offenders).toEqual([]);
  });
});

describe('dashboard work order table', () => {
  it('shows translated statuses and priorities', async () => {
    mockSampleApi();
    mockOwnerSession();
    render(
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <BrowserRouter>
              <DashboardPage />
            </BrowserRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
    const table = await screen.findByRole('table');
    expect(await within(table).findByText(enumLabel('IN_PROGRESS'))).toBeInTheDocument();
    expect(within(table).getAllByText(enumLabel('HIGH')).length).toBeGreaterThan(0);
    expect(within(table).queryByText('IN_PROGRESS')).not.toBeInTheDocument();
    expect(within(table).queryByText('HIGH')).not.toBeInTheDocument();
  });
});
