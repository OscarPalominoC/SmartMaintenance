/**
 * C-15: start/end evidences (1-10 per stage) uploaded as multipart, shown as
 * authenticated blob URLs, viewer modal with keyboard navigation.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { workOrdersApi } from '../lib/api/services';
import { CameraEvidenceCapture } from '../features/maintenance/components/CameraEvidenceCapture';
import { EvidenceGallery } from '../features/maintenance/components/EvidenceGallery';
import { TechnicianDashboard } from '../features/dashboard/TechnicianDashboard';
import type { WorkOrder, WorkOrderEvidence } from '../types/domain';
import { mockOwnerSession } from './fixtures/authSession';

// The finish button also needs the executor's signature: the pad is replaced by a one-click signer.
vi.mock('../components/forms/SignaturePad', () => ({
  SignaturePad: ({ onSave }: { onSave: (data: string) => void }) => (
    <button type="button" data-testid="mock-sign" onClick={() => onSave('data:image/png;base64,iVBORw0KGgo=')}>
      sign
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

const photo = (name = 'p.jpg') => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: 'image/jpeg' });

const evidence = (id: number, stage: 'BEFORE' | 'AFTER'): WorkOrderEvidence => ({
  id,
  order_id: 1,
  user_id: 4,
  stage,
  description: null,
  mime: 'image/webp',
  size_bytes: 1000,
  width: 1600,
  height: 1200,
  uploaded_at: '2026-12-08T10:00:00Z',
  url: `/evidences/${id}/file`,
});

let created = 0;
const revoked: string[] = [];

beforeEach(async () => {
  mockOwnerSession();
  await i18n.changeLanguage('es');
  created = 0;
  revoked.length = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test-${++created}`),
    revokeObjectURL: vi.fn((url: string) => { revoked.push(url); }),
  }));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('services: multipart upload and authenticated file', () => {
  it('uploadEvidences posts FormData with the stage and every file, without a JSON content type', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([evidence(1, 'BEFORE')]), { status: 201, headers: { 'Content-Type': 'application/json' } }),
    );
    const result = await workOrdersApi.uploadEvidences(7, 'BEFORE', [photo('a.jpg'), photo('b.jpg')]);
    expect(result).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/work-orders/7/evidences');
    const body = (init as RequestInit).body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('stage')).toBe('BEFORE');
    expect(body.getAll('files')).toHaveLength(2);
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['Content-Type']).toBeUndefined();
  });

  it('getEvidenceBlob fetches the evidence url with the session', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'Content-Type': 'image/webp' } }),
    );
    const blob = await workOrdersApi.getEvidenceBlob(evidence(3, 'AFTER'));
    expect(blob.size).toBe(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/evidences/3/file');
  });
});

describe('CameraEvidenceCapture', () => {
  it('queues several photos for the chosen stage and uploads them together', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 2, AFTER: 0 }} onUpload={onUpload} />);
    fireEvent.click(screen.getByTestId('stage-btn-after'));
    fireEvent.change(screen.getByTestId('gallery-file-input'), { target: { files: [photo('a.jpg'), photo('b.jpg')] } });
    expect(await screen.findAllByTestId('queued-evidence')).toHaveLength(2);
    expect(screen.getByTestId('evidence-stage-counter')).toHaveTextContent('2/10');
    fireEvent.click(screen.getByTestId('confirm-upload-evidence-btn'));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    const [stage, files] = onUpload.mock.calls[0];
    expect(stage).toBe('AFTER');
    expect(files).toHaveLength(2);
    await waitFor(() => expect(screen.queryAllByTestId('queued-evidence')).toHaveLength(0));
  });

  it('never queues more than 10 photos per stage, counting the uploaded ones', async () => {
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 9, AFTER: 0 }} onUpload={vi.fn()} />);
    fireEvent.change(screen.getByTestId('gallery-file-input'), { target: { files: [photo('a.jpg'), photo('b.jpg')] } });
    expect(await screen.findAllByTestId('queued-evidence')).toHaveLength(1);
    expect(screen.getByTestId('evidence-stage-counter')).toHaveTextContent('10/10');
    expect(screen.getByRole('alert')).toHaveTextContent(/10/);
  });

  it('refuses formats the server does not accept (HEIC) instead of queueing them', async () => {
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={vi.fn()} />);
    const heic = new File([new Uint8Array([0, 0, 0, 24])], 'IMG_1.heic', { type: 'image/heic' });
    const twin = new File([new Uint8Array([0, 0, 0, 24])], 'IMG_1.heic', { type: 'image/heic' });
    fireEvent.change(screen.getByTestId('camera-file-input'), { target: { files: [heic, twin, photo()] } });
    expect(await screen.findAllByTestId('queued-evidence')).toHaveLength(1);
    expect(screen.getByRole('alert').querySelectorAll('p')).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent('IMG_1.heic');
  });

  it('queues a camera photo whose browser reports no MIME type (the server checks the bytes)', async () => {
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={vi.fn()} />);
    const untyped = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'IMG_2.jpg', { type: '' });
    fireEvent.change(screen.getByTestId('camera-file-input'), { target: { files: [untyped] } });
    expect(await screen.findAllByTestId('queued-evidence')).toHaveLength(1);
  });

  it('keeps the queue when the upload fails, and revokes previews on unmount', async () => {
    const onUpload = vi.fn().mockRejectedValue(new ApiError(422, 'bad'));
    const { unmount } = renderUi(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={onUpload} />);
    fireEvent.change(screen.getByTestId('camera-file-input'), { target: { files: [photo()] } });
    await screen.findByTestId('queued-evidence');
    fireEvent.click(screen.getByTestId('confirm-upload-evidence-btn'));
    await waitFor(() => expect(onUpload).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.getByTestId('queued-evidence')).toBeInTheDocument();
    unmount();
    expect(revoked).toContain('blob:test-1');
  });
});

describe('EvidenceGallery and viewer', () => {
  it('groups photos by stage, loads them as blob URLs and revokes them on unmount', async () => {
    vi.spyOn(workOrdersApi, 'getEvidenceBlob').mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));
    const { unmount } = renderUi(
      <EvidenceGallery evidences={[evidence(1, 'BEFORE'), evidence(2, 'AFTER'), evidence(3, 'AFTER')]} />,
    );
    const before = screen.getByTestId('evidence-group-BEFORE');
    const after = screen.getByTestId('evidence-group-AFTER');
    await waitFor(() => expect(within(before).getAllByRole('img')).toHaveLength(1));
    await waitFor(() => expect(within(after).getAllByRole('img')).toHaveLength(2));
    expect(within(before).getByRole('img').getAttribute('src')).toMatch(/^blob:test-/);
    unmount();
    expect(revoked).toHaveLength(3);
  });

  it('opens a viewer that moves with the arrow keys and closes with Escape', async () => {
    vi.spyOn(workOrdersApi, 'getEvidenceBlob').mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));
    renderUi(<EvidenceGallery evidences={[evidence(1, 'BEFORE'), evidence(2, 'AFTER')]} />);
    await waitFor(() => expect(screen.getAllByTestId('evidence-thumb')).toHaveLength(2));
    fireEvent.click(screen.getAllByTestId('evidence-thumb')[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('evidence-viewer-position')).toHaveTextContent('1 / 2');
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(within(dialog).getByTestId('evidence-viewer-position')).toHaveTextContent('2 / 2');
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
    expect(within(dialog).getByTestId('evidence-viewer-position')).toHaveTextContent('1 / 2');
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Technician: finishing requires start and end photos', () => {
  const order: WorkOrder = {
    id: 1, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS',
    description: 'Cambio de husillo',
  } as WorkOrder;

  it('the finish button stays disabled until both stages have photos', async () => {
    const getEvidences = vi.spyOn(workOrdersApi, 'getEvidences').mockResolvedValue([evidence(1, 'BEFORE')]);
    vi.spyOn(workOrdersApi, 'getEvidenceBlob').mockResolvedValue(new Blob(['x']));
    renderUi(<TechnicianDashboard currentUserId={4} workOrders={[order]} equipments={[]} onRefresh={vi.fn()} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('resume-wo-1'));
    await waitFor(() => expect(getEvidences).toHaveBeenCalledWith(1));
    const finish = await screen.findByTestId('confirm-complete-wo-btn');
    await waitFor(() => expect(finish).toBeDisabled());
    expect(screen.getByTestId('evidence-requirement-hint')).toBeInTheDocument();

    vi.spyOn(workOrdersApi, 'uploadEvidences').mockResolvedValue([evidence(2, 'AFTER')]);
    fireEvent.click(screen.getByTestId('stage-btn-after'));
    fireEvent.change(screen.getByTestId('gallery-file-input'), { target: { files: [photo()] } });
    await screen.findByTestId('queued-evidence');
    fireEvent.click(screen.getByTestId('confirm-upload-evidence-btn'));
    await waitFor(() => expect(screen.getByTestId('signature-requirement-hint')).toBeInTheDocument());
    expect(screen.getByTestId('confirm-complete-wo-btn')).toBeDisabled();
    fireEvent.click(screen.getByTestId('mock-sign'));
    await waitFor(() => expect(screen.getByTestId('confirm-complete-wo-btn')).toBeEnabled());
  });
});

describe('Technician: a late response never shows another order photos', () => {
  it('ignores the evidences of an order that is no longer open', async () => {
    const orders = [1, 2].map((id) => ({
      id, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS', description: `OT ${id}`,
    })) as WorkOrder[];
    let releaseFirst: (list: WorkOrderEvidence[]) => void = () => undefined;
    vi.spyOn(workOrdersApi, 'getEvidences').mockImplementation((orderId: number) =>
      orderId === 1
        ? new Promise<WorkOrderEvidence[]>((resolve) => { releaseFirst = resolve; })
        : Promise.resolve([]),
    );
    vi.spyOn(workOrdersApi, 'getEvidenceBlob').mockResolvedValue(new Blob(['x']));
    renderUi(<TechnicianDashboard currentUserId={4} workOrders={orders} equipments={[]} onRefresh={vi.fn()} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByTestId('resume-wo-1'));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('resume-wo-2'));
    await act(async () => { releaseFirst([evidence(1, 'BEFORE'), evidence(2, 'AFTER')]); });
    expect(screen.getByTestId('confirm-complete-wo-btn')).toBeDisabled();
    expect(screen.queryAllByTestId('evidence-thumb')).toHaveLength(0);
  });
});
