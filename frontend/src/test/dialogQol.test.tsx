/**
 * C-23: dialogs behave the same everywhere (WCAG 2.2 AA, QoL Tier 1).
 * - They are announced as modal dialogs with their title.
 * - Focus moves inside on open, Tab stays inside, and returns to the opener on close.
 * - Escape closes only the topmost dialog.
 * - A form with unsaved changes asks before discarding them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React, { useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { Modal } from '../components/ui/Modal';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { GenerateReportModal } from '../features/reports/components/GenerateReportModal';
import { PermissionMatrixModal } from '../features/roles/components/PermissionMatrixModal';
import { ContactSupportModal } from '../features/help/components/ContactSupportModal';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

const providers = (ui: React.ReactElement) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>{ui}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockOwnerSession();
  mockSampleApi();
});
afterEach(() => vi.restoreAllMocks());

const Harness: React.FC<{ dirty?: boolean; onClose?: () => void }> = ({ dirty = false, onClose = () => {} }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open</button>
      <Modal
        isOpen={open}
        dirty={dirty}
        title="Nuevo registro"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      >
        <input aria-label="first" />
        <button>last</button>
      </Modal>
    </>
  );
};

describe('Modal', () => {
  it('is a labelled modal dialog with a named close button', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('open'));
    const dialog = screen.getByRole('dialog', { name: 'Nuevo registro' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('button', { name: i18n.t('common.close') })).toBeInTheDocument();
  });

  it('moves focus to the first field, traps Tab and gives focus back on close', async () => {
    render(<Harness />);
    const opener = screen.getByText('open');
    await userEvent.click(opener);
    expect(screen.getByLabelText('first')).toHaveFocus();
    await userEvent.tab(); // last
    await userEvent.tab(); // close button (header) wraps before leaving
    await userEvent.tab();
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('asks before discarding unsaved changes, and Escape on the question keeps editing', async () => {
    const onClose = vi.fn();
    render(<Harness dirty onClose={onClose} />);
    await userEvent.click(screen.getByText('open'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('modal-discard-confirm')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('modal-discard-confirm')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: i18n.t('common.close') }));
    await userEvent.click(screen.getByRole('button', { name: i18n.t('common.unsaved.discard') }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape closes only the topmost of two stacked dialogs', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <Modal isOpen title="outer" onClose={outer}>
        <Modal isOpen title="inner" onClose={inner}>
          <input aria-label="inner field" />
        </Modal>
      </Modal>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
});

describe('forms protect unsaved work', () => {
  it('the equipment form asks before closing once something was typed', async () => {
    providers(<EquipmentPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('equipment.addNew') }));
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); // untouched: closes at once

    await userEvent.click(screen.getByRole('button', { name: i18n.t('equipment.addNew') }));
    await userEvent.type(within(screen.getByRole('dialog')).getByPlaceholderText(i18n.t('equipment.form.codePlaceholder')), 'X-1');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByTestId('modal-discard-confirm')).toBeInTheDocument();
    expect(dialog).not.toBeInTheDocument(); // (the first instance is gone; a new one is open)
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('custom dialogs share the same behaviour', () => {
  it.each([
    ['GenerateReportModal', (onClose: () => void) => <GenerateReportModal isOpen onClose={onClose} onReportGenerated={vi.fn()} />],
    [
      'PermissionMatrixModal',
      (onClose: () => void) => (
        <PermissionMatrixModal
          isOpen
          onClose={onClose}
          role={{ id: 5, company_id: 1, code: 'SUPERVISOR', name: 'Supervisor', description: '', system: false, active: true }}
        />
      ),
    ],
    ['ContactSupportModal', (onClose: () => void) => <ContactSupportModal isOpen onClose={onClose} />],
  ])('%s is a modal dialog that closes with Escape', async (_name, build) => {
    const onClose = vi.fn();
    providers(build(onClose));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('every overlay dialog uses the shared behaviour', () => {
  // Own, tested implementations: the evidence viewer (arrows) and the global search (list keys).
  // The mobile sidebar backdrop is not a dialog.
  const OWN = ['EvidenceViewerModal.tsx', 'GlobalSearchModal.tsx', 'AppLayout.tsx'];
  const sources = import.meta.glob(['../features/**/*.tsx', '../components/**/*.tsx'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  it('through Modal or useDialog', () => {
    const offenders = Object.entries(sources)
      .filter(([file, source]) => /fixed inset-0/.test(source) && !OWN.some((name) => file.endsWith(name)))
      .filter(([file, source]) => !file.endsWith('ui/Modal.tsx') && !/useDialog\(|useDialog</.test(source))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });
});
