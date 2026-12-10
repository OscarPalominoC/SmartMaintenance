/**
 * QA lane 3 (C-30, C-40): signatures by the assigned technician with the client's identity,
 * the technician without dispatch actions, an empty-signature warning and live photos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { workOrdersApi } from '../lib/api/services';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { SignPanel, SignatureList } from '../features/maintenance/components/OrderSignatures';
import { CameraEvidenceCapture } from '../features/maintenance/components/CameraEvidenceCapture';
import { ReviewWorkOrderModal } from '../features/maintenance/components/ReviewWorkOrderModal';
import type { WorkOrder, WorkOrderEvidence, WorkOrderSignature } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_USERS, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

vi.mock('../components/forms/SignaturePad', async () => {
  const actual = await vi.importActual<typeof import('../components/forms/SignaturePad')>('../components/forms/SignaturePad');
  return {
    SignaturePad: ({ onSave, onCancel, title }: { onSave: (data: string) => void; onCancel: () => void; title?: string }) => (
      <div data-testid="pad">
        <span>{title}</span>
        <button onClick={() => onSave('data:image/png;base64,iVBORw0KGgo=')} data-testid="mock-sign">sign</button>
        <button onClick={onCancel} data-testid="mock-cancel">cancel</button>
      </div>
    ),
    RealSignaturePad: actual.SignaturePad,
  };
});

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

const TECH_PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: false, approve: false },
  SIGNATURES: { read: true, write: true, delete: false, approve: false },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
};
const SUPERVISOR_PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: true, approve: true },
  SIGNATURES: { read: true, write: true, delete: false, approve: true },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
};

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockSampleApi();
  vi.spyOn(workOrdersApi, 'getReviews').mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('SignPanel', () => {
  it('signs as the technician without identity fields', async () => {
    const onSubmit = vi.fn();
    renderUi(<SignPanel hasClientSignature={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(screen.queryByTestId('signer-name')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('mock-sign'));
    expect(onSubmit).toHaveBeenCalledWith({ type: 'TECHNICIAN', signature: PNG });
  });

  it('asks the client name and document before showing the pad, then sends them', () => {
    const onSubmit = vi.fn();
    renderUi(<SignPanel hasClientSignature={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByTestId('sign-tab-CLIENT'));
    expect(screen.queryByTestId('pad')).not.toBeInTheDocument();
    expect(screen.getByTestId('signer-identity-hint')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nombre de quien firma'), { target: { value: '  Ana Ruiz ' } });
    expect(screen.queryByTestId('pad')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Documento de identidad'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByTestId('mock-sign'));
    expect(onSubmit).toHaveBeenCalledWith({
      type: 'CLIENT',
      signature: PNG,
      signer_name: 'Ana Ruiz',
      signer_document: '12345678',
    });
  });

  it('drops the client tab once a client signature exists', () => {
    renderUi(<SignPanel hasClientSignature onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByTestId('sign-tab-CLIENT')).not.toBeInTheDocument();
  });
});

describe('SignatureList', () => {
  const sig = (over: Partial<WorkOrderSignature>): WorkOrderSignature => ({
    id: 1, order_id: 1, user_id: 4, type: 'CLIENT', signature: PNG, signed_at: '2026-12-08T10:00:00Z', ...over,
  });

  it('reads "signed by X (doc) - recorded by Y" for a client signature', () => {
    renderUi(
      <SignatureList
        signatures={[sig({ signer_name: 'Ana Ruiz', signer_document: '12345678' })]}
        users={SAMPLE_USERS}
      />,
    );
    expect(screen.getByTestId('signature-signer')).toHaveTextContent('Firmado por Ana Ruiz (12345678) — registrado por Mateo Hernández');
  });

  it('labels the exceptional closure signature', () => {
    renderUi(<SignatureList signatures={[sig({ type: 'EXCEPTION' })]} users={[]} />);
    expect(screen.getByText('Cierre por excepción')).toBeInTheDocument();
  });
});

describe('WorkOrdersPage: signature panel and dispatch actions by role', () => {
  const openOrder = async (index: number) => {
    const buttons = await screen.findAllByTestId('wo-view-btn');
    fireEvent.click(buttons[index]);
  };

  it('the assigned technician signs an order in progress and cannot edit, reassign or cancel', async () => {
    mockRoleSession(4, 'FIELD_TECHNICIAN', TECH_PERMS);
    const add = vi.spyOn(workOrdersApi, 'addSignature').mockResolvedValue({
      id: 9, order_id: 1, user_id: 4, type: 'TECHNICIAN', signature: PNG, signed_at: '2026-12-08T10:00:00Z',
    });
    renderUi(<WorkOrdersPage />);
    await openOrder(0);
    expect(screen.queryByTestId('wo-edit-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('wo-archive-btn')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Reprogramar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('wo-edit-detail-btn')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByTestId('wo-tab-signatures'));
    fireEvent.click(await screen.findByRole('button', { name: 'Firmar en Pantalla' }));
    fireEvent.click(screen.getByTestId('mock-sign'));
    await waitFor(() => expect(add).toHaveBeenCalledWith(1, { type: 'TECHNICIAN', signature: PNG }));
  });

  it('offers no signing on an order that is only assigned', async () => {
    mockRoleSession(4, 'FIELD_TECHNICIAN', TECH_PERMS);
    renderUi(<WorkOrdersPage />);
    await openOrder(1);
    fireEvent.click(await screen.findByTestId('wo-tab-signatures'));
    expect(screen.queryByRole('button', { name: 'Firmar en Pantalla' })).not.toBeInTheDocument();
  });

  it('a supervisor keeps edit and cancel but does not sign for the technician', async () => {
    mockRoleSession(3, 'SUPERVISOR', SUPERVISOR_PERMS);
    renderUi(<WorkOrdersPage />);
    expect((await screen.findAllByTestId('wo-edit-btn')).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('wo-archive-btn').length).toBeGreaterThan(0);
    await openOrder(0);
    expect(screen.getByTestId('wo-edit-detail-btn')).toBeInTheDocument();
    fireEvent.click(await screen.findByTestId('wo-tab-signatures'));
    expect(screen.queryByRole('button', { name: 'Firmar en Pantalla' })).not.toBeInTheDocument();
  });
});

describe('SignaturePad: empty signature', () => {
  it('warns instead of saving a blank pad', async () => {
    const { RealSignaturePad } = (await import('../components/forms/SignaturePad')) as unknown as {
      RealSignaturePad: React.FC<{ onSave: (s: string) => void; onCancel: () => void }>;
    };
    const onSave = vi.fn();
    renderUi(<RealSignaturePad onSave={onSave} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar firma' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('signature-empty-warning')).toHaveTextContent('Dibuja la firma antes de guardarla.');
  });
});

describe('CameraEvidenceCapture: live camera (C-40)', () => {
  const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'g.jpg', { type: 'image/jpeg' });
  let getUserMedia: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
    getUserMedia = vi.fn();
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });

  it('opens the rear camera and uploads the shot as LIVE', async () => {
    const stop = vi.fn();
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as never);
    HTMLCanvasElement.prototype.toBlob = (cb: BlobCallback) => cb(new Blob(['x'], { type: 'image/jpeg' }));
    const onUpload = vi.fn().mockResolvedValue(undefined);
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={onUpload} />);
    fireEvent.click(screen.getByTestId('open-camera-btn'));
    const video = await screen.findByTestId('live-camera-video');
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });
    fireEvent.loadedMetadata(video);
    await waitFor(() => expect(screen.getByTestId('live-camera-take')).toBeEnabled());
    fireEvent.click(screen.getByTestId('live-camera-take'));
    await screen.findAllByTestId('queued-evidence');
    fireEvent.click(screen.getByTestId('confirm-upload-evidence-btn'));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    expect(onUpload.mock.calls[0][2]).toBe('LIVE');
    fireEvent.click(screen.getByTestId('live-camera-close'));
    expect(stop).toHaveBeenCalled();
  });

  it('marks photos from the device picker as FALLBACK', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={onUpload} />);
    fireEvent.change(screen.getByTestId('gallery-file-input'), { target: { files: [photo] } });
    await screen.findAllByTestId('queued-evidence');
    fireEvent.click(screen.getByTestId('confirm-upload-evidence-btn'));
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    expect(onUpload.mock.calls[0][2]).toBe('FALLBACK');
  });

  it('offers a button for the device camera input when the browser refuses the camera', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    renderUi(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={vi.fn()} />);
    const click = vi.spyOn(screen.getByTestId('camera-file-input'), 'click');
    fireEvent.click(screen.getByTestId('open-camera-btn'));
    fireEvent.click(await screen.findByTestId('open-picker-fallback-btn'));
    expect(click).toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo abrir la cámara');
    expect(screen.queryByTestId('live-camera')).not.toBeInTheDocument();
  });
});

describe('ReviewWorkOrderModal: photo warning', () => {
  const order = { ...SAMPLE_WORK_ORDERS[0], status: 'IN_REVIEW' } as WorkOrder;
  const evidence = (over: Partial<WorkOrderEvidence>): WorkOrderEvidence => ({
    id: 1, order_id: 1, user_id: 4, stage: 'BEFORE', uploaded_at: '2026-12-08T10:00:00Z', url: '/evidences/1/file', ...over,
  });

  it('warns about FALLBACK photos and photos older than 24 hours, and stays quiet otherwise', async () => {
    mockRoleSession(7, 'SUPERVISOR', SUPERVISOR_PERMS);
    const getEvidences = vi.spyOn(workOrdersApi, 'getEvidences').mockResolvedValue([evidence({ source: 'FALLBACK' })]);
    const first = renderUi(<ReviewWorkOrderModal order={order} onClose={vi.fn()} onDone={vi.fn()} />);
    expect(await screen.findByTestId('review-photo-warning')).toBeInTheDocument();
    first.unmount();

    getEvidences.mockResolvedValue([evidence({ source: 'LIVE', exif_age_minutes: 1441 })]);
    const second = renderUi(<ReviewWorkOrderModal order={order} onClose={vi.fn()} onDone={vi.fn()} />);
    expect(await screen.findByTestId('review-photo-warning')).toBeInTheDocument();
    second.unmount();

    getEvidences.mockResolvedValue([evidence({ source: 'LIVE', exif_age_minutes: 5 })]);
    renderUi(<ReviewWorkOrderModal order={order} onClose={vi.fn()} onDone={vi.fn()} />);
    await waitFor(() => expect(getEvidences).toHaveBeenCalledTimes(3));
    await screen.findAllByTestId('evidence-thumb');
    expect(screen.queryByTestId('review-photo-warning')).not.toBeInTheDocument();
  });
});
