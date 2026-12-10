/**
 * Code-review fixes: technician start payload, EXCEPTION closure signature,
 * SKIPPED calendar events, and the live camera lifecycle.
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { maintenanceApi, workOrdersApi } from '../lib/api/services';
import { CameraEvidenceCapture } from '../features/maintenance/components/CameraEvidenceCapture';
import { ClosureSummary } from '../features/maintenance/components/ClosureSummary';
import { TechnicianDashboard } from '../features/dashboard/TechnicianDashboard';
import { useNextMaintenance } from '../features/dashboard/useNextMaintenance';
import type { WorkOrder } from '../types/domain';
import { mockOwnerSession } from './fixtures/authSession';

const wrap = (ui: React.ReactNode) => (
  <ThemeProvider>
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>{ui}</BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  </ThemeProvider>
);

const counts = { BEFORE: 0, AFTER: 0 };

describe('useNextMaintenance', () => {
  it('ignores COMPLETED and SKIPPED events', async () => {
    vi.spyOn(maintenanceApi, 'getPlans').mockResolvedValue([{ id: 1, equipment_id: 9 }] as never);
    vi.spyOn(maintenanceApi, 'getCalendar').mockResolvedValue([
      { id: 1, plan_id: 1, scheduled_date: '2030-01-01', status: 'SKIPPED' },
      { id: 2, plan_id: 1, scheduled_date: '2030-01-02', status: 'COMPLETED' },
      { id: 3, plan_id: 1, scheduled_date: '2030-02-01', status: 'PENDING' },
    ] as never);
    const { result } = renderHook(() => useNextMaintenance(), { wrapper: ({ children }) => wrap(children) });
    await waitFor(() => expect(result.current.get(9)).toBe('2030-02-01'));
  });
});

describe('ClosureSummary', () => {
  it('finds an EXCEPTION approval signature', async () => {
    mockOwnerSession();
    const getSelfie = vi.spyOn(workOrdersApi, 'getSelfieBlob').mockResolvedValue(new Blob(['x']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    render(
      wrap(
        <ClosureSummary
          order={{ id: 1, status: 'COMPLETED' } as WorkOrder}
          signatures={[{ id: 77, type: 'EXCEPTION', has_selfie: true, signature: 'x', signed_at: '2030-01-01T00:00:00Z' }] as never}
          reviews={[]}
          users={[]}
        />,
      ),
    );
    await waitFor(() => expect(getSelfie).toHaveBeenCalledWith(77));
  });
});

describe('TechnicianDashboard start', () => {
  it('sends only the status', async () => {
    mockOwnerSession();
    const update = vi.spyOn(workOrdersApi, 'update').mockResolvedValue({} as never);
    vi.spyOn(workOrdersApi, 'getEvidences').mockResolvedValue([] as never);
    const order = {
      id: 5, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'HIGH', status: 'ASSIGNED', description: 'Cambio',
    } as WorkOrder;
    render(wrap(<TechnicianDashboard currentUserId={4} workOrders={[order]} equipments={[]} onRefresh={vi.fn()} onNavigate={vi.fn()} />));
    fireEvent.click(screen.getByTestId('start-wo-5'));
    await waitFor(() => expect(update).toHaveBeenCalledWith(5, { status: 'IN_PROGRESS' }));
  });
});

describe('CameraEvidenceCapture live camera', () => {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;

  beforeEach(() => {
    stop.mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:p');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });

  it('stops the stream when unmounted while getUserMedia is pending', async () => {
    let resolve!: (s: MediaStream) => void;
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: () => new Promise<MediaStream>((r) => (resolve = r)) },
      configurable: true,
    });
    const { unmount } = render(wrap(<CameraEvidenceCapture counts={counts} onUpload={vi.fn()} />));
    fireEvent.click(screen.getByTestId('open-camera-btn'));
    unmount();
    await act(async () => resolve(stream));
    expect(stop).toHaveBeenCalled();
  });

  it('offers a visible picker button after a getUserMedia failure', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: () => Promise.reject(new Error('denied')) },
      configurable: true,
    });
    render(wrap(<CameraEvidenceCapture counts={counts} onUpload={vi.fn()} />));
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    fireEvent.click(screen.getByTestId('open-camera-btn'));
    const fallback = await screen.findByTestId('open-picker-fallback-btn');
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(fallback);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('keeps the capture button disabled until the video has dimensions', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: () => Promise.resolve(stream) },
      configurable: true,
    });
    render(wrap(<CameraEvidenceCapture counts={counts} onUpload={vi.fn()} />));
    fireEvent.click(screen.getByTestId('open-camera-btn'));
    const take = await screen.findByTestId('live-camera-take');
    expect(take).toBeDisabled();
    const video = screen.getByTestId('live-camera-video') as HTMLVideoElement;
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    fireEvent.loadedMetadata(video);
    await waitFor(() => expect(take).not.toBeDisabled());
    expect(i18n.language).toBeTruthy();
  });
});
