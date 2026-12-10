/**
 * C-27: the technician requests closure; a SUPERVISOR or WORKSHOP_MANAGER approves with
 * signature and selfie, or rejects with a reason. Nothing reaches COMPLETED by PATCH.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { workOrdersApi } from '../lib/api/services';
import { ReviewWorkOrderModal } from '../features/maintenance/components/ReviewWorkOrderModal';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { TechnicianDashboard } from '../features/dashboard/TechnicianDashboard';
import type { WorkOrder, WorkOrderApproval, WorkOrderEvidence, WorkOrderReview } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

// The canvas pad and the camera are covered elsewhere: here they hand back a result.
vi.mock('../components/forms/SignaturePad', () => ({
  SignaturePad: ({ onSave }: { onSave: (data: string) => void }) => (
    <button type="button" data-testid="mock-sign" onClick={() => onSave('data:image/png;base64,iVBORw0KGgo=')}>
      sign
    </button>
  ),
}));
vi.mock('../features/maintenance/components/SelfieCapture', () => ({
  SelfieCapture: ({ onCapture }: { onCapture: (photo: Blob | null) => void }) => (
    <button type="button" data-testid="mock-selfie" onClick={() => onCapture(new Blob(['selfie'], { type: 'image/jpeg' }))}>
      selfie
    </button>
  ),
}));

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

const REVIEWER_PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: false, approve: true },
  SIGNATURES: { read: true, write: true, delete: false, approve: true },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
};
const TECH_PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: false, approve: false },
  SIGNATURES: { read: true, write: true, delete: false, approve: false },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
};

const inReview: WorkOrder = { ...SAMPLE_WORK_ORDERS[0], status: 'IN_REVIEW' } as WorkOrder;
const evidence = (id: number, stage: 'BEFORE' | 'AFTER'): WorkOrderEvidence => ({
  id, order_id: inReview.id, user_id: 4, stage, uploaded_at: '2026-12-08T10:00:00Z', url: `/evidences/${id}/file`,
});

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockSampleApi();
  vi.spyOn(workOrdersApi, 'getEvidences').mockResolvedValue([evidence(1, 'BEFORE'), evidence(2, 'AFTER')]);
  vi.spyOn(workOrdersApi, 'getReviews').mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('ReviewWorkOrderModal', () => {
  it('approves only with signature and selfie, once', async () => {
    mockRoleSession(7, 'SUPERVISOR', REVIEWER_PERMS);
    let release: (order: WorkOrderApproval) => void = () => undefined;
    const approve = vi.spyOn(workOrdersApi, 'approve').mockImplementation(
      () => new Promise<WorkOrderApproval>((resolve) => { release = resolve; }),
    );
    const onDone = vi.fn();
    renderUi(<ReviewWorkOrderModal order={inReview} onClose={vi.fn()} onDone={onDone} />);
    expect(await screen.findAllByTestId('evidence-thumb')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('review-choose-approve'));
    const confirm = screen.getByTestId('review-approve-btn');
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByTestId('mock-sign'));
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByTestId('mock-selfie'));
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByTestId('selfie-consent-checkbox'));
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    const [orderId, signature, selfie] = approve.mock.calls[0];
    expect(orderId).toBe(inReview.id);
    expect(signature).toBeInstanceOf(Blob);
    expect((signature as Blob).type).toBe('image/png');
    expect(selfie).toBeInstanceOf(Blob);
    release({ ...inReview, status: 'COMPLETED', next_maintenance: null });
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED' })));
  });

  it('rejects only with a reason of at least 10 characters', async () => {
    mockRoleSession(7, 'WORKSHOP_MANAGER', REVIEWER_PERMS);
    const reject = vi.spyOn(workOrdersApi, 'reject').mockResolvedValue({ ...inReview, status: 'IN_PROGRESS' });
    renderUi(<ReviewWorkOrderModal order={inReview} onClose={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('review-choose-reject'));
    const confirm = screen.getByTestId('review-reject-btn');
    fireEvent.change(screen.getByTestId('review-reject-reason'), { target: { value: 'corto' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId('review-reject-reason'), { target: { value: 'Falta la foto del sello nuevo' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(reject).toHaveBeenCalledWith(inReview.id, 'Falta la foto del sello nuevo'));
  });

  it('offers the exceptional closure only to the owner or an admin', async () => {
    mockRoleSession(7, 'SUPERVISOR', REVIEWER_PERMS);
    const { unmount } = renderUi(<ReviewWorkOrderModal order={inReview} onClose={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('review-choose-approve'));
    expect(screen.queryByTestId('review-exception-toggle')).not.toBeInTheDocument();
    unmount();

    mockRoleSession(9, 'ADMIN', REVIEWER_PERMS);
    const exception = vi.spyOn(workOrdersApi, 'approveException').mockResolvedValue({ ...inReview, status: 'COMPLETED', next_maintenance: null });
    renderUi(<ReviewWorkOrderModal order={inReview} onClose={vi.fn()} onDone={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('review-exception-toggle'));
    fireEvent.click(screen.getByTestId('mock-sign'));
    const confirm = screen.getByTestId('review-exception-btn');
    fireEvent.change(screen.getByTestId('review-exception-justification'), { target: { value: 'corta' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId('review-exception-justification'), {
      target: { value: 'La tablet del supervisor no tiene cámara frontal' },
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(exception).toHaveBeenCalledWith(inReview.id, expect.any(Blob), 'La tablet del supervisor no tiene cámara frontal'));
  });
});

describe('Kanban and detail', () => {
  it('a reviewer opens the review from the Kanban; nothing completes by PATCH', async () => {
    mockRoleSession(7, 'SUPERVISOR', REVIEWER_PERMS);
    vi.spyOn(workOrdersApi, 'getAll').mockResolvedValue([inReview]);
    const update = vi.spyOn(workOrdersApi, 'update');
    renderUi(<WorkOrdersPage />);
    fireEvent.click(await screen.findByTestId('view-kanban-btn'));
    fireEvent.click(await screen.findByTestId(`kanban-review-${inReview.id}`));
    expect(await screen.findByTestId('review-wo-modal')).toBeInTheDocument();
    for (const call of update.mock.calls) {
      expect(['COMPLETED', 'IN_REVIEW']).not.toContain((call[1] as { status?: string }).status);
    }
  });

  it('the assigned technician sends the order to review with submit, and never sees the review action', async () => {
    mockRoleSession(4, 'FIELD_TECHNICIAN', TECH_PERMS);
    const inProgress = { ...SAMPLE_WORK_ORDERS[0], status: 'IN_PROGRESS' } as WorkOrder;
    vi.spyOn(workOrdersApi, 'getAll').mockResolvedValue([inProgress, { ...inReview, id: 77 }]);
    const submit = vi.spyOn(workOrdersApi, 'submit').mockResolvedValue({ ...inProgress, status: 'IN_REVIEW' });
    const update = vi.spyOn(workOrdersApi, 'update');
    renderUi(<WorkOrdersPage />);
    fireEvent.click(await screen.findByTestId('view-kanban-btn'));
    expect(await screen.findByTestId(`kanban-submit-${inProgress.id}`)).toBeInTheDocument();
    expect(screen.queryByTestId('kanban-review-77')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`kanban-submit-${inProgress.id}`));
    // "I finished" asks for the executor's signature and sends it with the request.
    expect(await screen.findByTestId('submit-review-confirm')).toBeDisabled();
    fireEvent.click(screen.getByTestId('mock-sign'));
    fireEvent.click(screen.getByTestId('submit-review-confirm'));
    await waitFor(() => expect(submit).toHaveBeenCalledWith(inProgress.id, 'data:image/png;base64,iVBORw0KGgo='));
    expect(update).not.toHaveBeenCalled();
  });

  it('the edit form never offers IN_REVIEW or COMPLETED as a target', async () => {
    mockRoleSession(7, 'SUPERVISOR', REVIEWER_PERMS);
    renderUi(<WorkOrdersPage />);
    const options = await screen.findAllByRole('option');
    const editTargets = options.filter((o) => o.closest('[data-testid="wo-status-select"]'));
    for (const option of editTargets) {
      expect(['IN_REVIEW', 'COMPLETED']).not.toContain((option as HTMLOptionElement).value);
    }
  });
});

describe('Technician dashboard', () => {
  it('finishing calls submit and shows the reason of the last rejection', async () => {
    mockRoleSession(4, 'FIELD_TECHNICIAN', TECH_PERMS);
    const order = { ...SAMPLE_WORK_ORDERS[0], status: 'IN_PROGRESS' } as WorkOrder;
    const rejected: WorkOrderReview = {
      id: 1, order_id: order.id, reviewer_id: 7, decision: 'REJECTED', reason: 'Falta la foto del sello nuevo', created_at: '2026-12-08T10:00:00Z',
    };
    vi.spyOn(workOrdersApi, 'getReviews').mockResolvedValue([rejected]);
    const submit = vi.spyOn(workOrdersApi, 'submit').mockResolvedValue({ ...order, status: 'IN_REVIEW' });
    const update = vi.spyOn(workOrdersApi, 'update');
    renderUi(<TechnicianDashboard workOrders={[order]} equipments={[]} currentUserId={4} onRefresh={vi.fn()} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId(`resume-wo-${order.id}`));
    expect(await screen.findByTestId('last-rejection-reason')).toHaveTextContent('Falta la foto del sello nuevo');
    const finish = screen.getByTestId('confirm-complete-wo-btn');
    expect(finish).toBeDisabled(); // no signature yet
    fireEvent.click(screen.getByTestId('mock-sign'));
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await waitFor(() => expect(submit).toHaveBeenCalledWith(order.id, 'data:image/png;base64,iVBORw0KGgo='));
    for (const call of update.mock.calls) {
      expect((call[1] as { status?: string }).status).not.toBe('IN_REVIEW');
    }
  });

  it('shows the approver selfie only to roles that may see it', async () => {
    const completed = { ...SAMPLE_WORK_ORDERS[0], status: 'COMPLETED', closed_by: 7 } as WorkOrder;
    vi.spyOn(workOrdersApi, 'getAll').mockResolvedValue([completed]);
    vi.spyOn(workOrdersApi, 'getSignatures').mockResolvedValue([
      { id: 5, order_id: completed.id, user_id: 7, type: 'SUPERVISOR', signature: 'data:image/png;base64,AA==', signed_at: '2026-12-08T10:00:00Z', has_selfie: true },
    ]);
    const selfie = vi.spyOn(workOrdersApi, 'getSelfieBlob').mockResolvedValue(new Blob(['s'], { type: 'image/webp' }));

    mockRoleSession(4, 'FIELD_TECHNICIAN', TECH_PERMS);
    const { unmount } = renderUi(<WorkOrdersPage />);
    fireEvent.click((await screen.findAllByTestId('wo-view-btn'))[0]);
    fireEvent.click(await screen.findByTestId('wo-tab-signatures'));
    expect(await screen.findByTestId('closure-summary')).toBeInTheDocument();
    expect(screen.queryByTestId('approver-selfie')).not.toBeInTheDocument();
    expect(selfie).not.toHaveBeenCalled();
    unmount();

    mockRoleSession(7, 'SUPERVISOR', REVIEWER_PERMS);
    renderUi(<WorkOrdersPage />);
    fireEvent.click((await screen.findAllByTestId('wo-view-btn'))[0]);
    fireEvent.click(await screen.findByTestId('wo-tab-signatures'));
    const summary = await screen.findByTestId('closure-summary');
    await waitFor(() => expect(within(summary).getByTestId('approver-selfie')).toBeInTheDocument());
    expect(selfie).toHaveBeenCalledWith(5);
  });
});
