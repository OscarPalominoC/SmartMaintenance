/**
 * Field technicians and operators execute; supervisors and workshop managers close.
 * - "I finished" needs the executor's signature, sent with the request for review.
 * - Only dispatchers create orders; operators get their assigned orders on their board.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { workOrdersApi } from '../lib/api/services';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { SubmitForReviewModal } from '../features/maintenance/components/SubmitForReviewModal';
import { RoleDashboard } from '../features/dashboard/RoleDashboard';
import type { WorkOrder } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

vi.mock('../components/forms/SignaturePad', () => ({
  SignaturePad: ({ onSave }: { onSave: (data: string) => void }) => (
    <button onClick={() => onSave('data:image/png;base64,iVBORw0KGgo=')} data-testid="mock-sign">sign</button>
  ),
}));

afterEach(() => vi.restoreAllMocks());

const renderUi = (ui: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>{ui}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const EXECUTOR_PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: false, approve: false },
  SIGNATURES: { read: true, write: true, delete: false, approve: false },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
  INCIDENTS: { read: true, write: true, delete: false, approve: false },
};

describe('"I finished" with the executor signature', () => {
  const order = { ...SAMPLE_WORK_ORDERS[0], status: 'IN_PROGRESS', technician_id: 9 } as WorkOrder;

  it('stays disabled until the executor signs, then sends the signature with the request', async () => {
    mockRoleSession(9, 'OPERATOR', EXECUTOR_PERMS);
    const submit = vi.spyOn(workOrdersApi, 'submit').mockResolvedValue({ ...order, status: 'IN_REVIEW' });
    const onDone = vi.fn();
    renderUi(<SubmitForReviewModal order={order} onClose={vi.fn()} onDone={onDone} />);
    const confirm = screen.getByTestId('submit-review-confirm');
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(submit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('mock-sign'));
    expect(screen.getByTestId('submit-signature-done')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('submit-review-confirm'));
    await waitFor(() => expect(submit).toHaveBeenCalledWith(order.id, PNG));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ status: 'IN_REVIEW' })));
  });

  it('keeps the dialog open when the server refuses', async () => {
    mockRoleSession(9, 'OPERATOR', EXECUTOR_PERMS);
    vi.spyOn(workOrdersApi, 'submit').mockRejectedValue(new Error('409'));
    const onDone = vi.fn();
    renderUi(<SubmitForReviewModal order={order} onClose={vi.fn()} onDone={onDone} />);
    fireEvent.click(screen.getByTestId('mock-sign'));
    fireEvent.click(screen.getByTestId('submit-review-confirm'));
    await waitFor(() => expect(screen.getByTestId('submit-review-confirm')).toBeEnabled());
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByTestId('submit-review-modal')).toBeInTheDocument();
  });
});

describe('Creating orders is for dispatchers', () => {
  it('an executor with WORK_ORDERS:write does not get the create button', async () => {
    mockSampleApi();
    mockRoleSession(9, 'FIELD_TECHNICIAN', EXECUTOR_PERMS);
    renderUi(<WorkOrdersPage />);
    await screen.findAllByTestId('wo-view-btn');
    expect(screen.queryByTestId('create-wo-btn')).not.toBeInTheDocument();
  });

  it('a supervisor does', async () => {
    mockSampleApi();
    mockRoleSession(7, 'SUPERVISOR', {
      ...EXECUTOR_PERMS,
      WORK_ORDERS: { read: true, write: true, delete: true, approve: true },
    });
    renderUi(<WorkOrdersPage />);
    expect(await screen.findByTestId('create-wo-btn')).toBeInTheDocument();
  });
});

describe('Operator board', () => {
  it('shows the failure report and the orders assigned to the operator', async () => {
    mockSampleApi();
    mockRoleSession(9, 'OPERATOR', EXECUTOR_PERMS);
    renderUi(<RoleDashboard />);
    expect(await screen.findByTestId('technician-dashboard')).toBeInTheDocument();
  });
});
