/** C-27: the approver's selfie comes from the front camera, never from the gallery. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import i18n from '../lib/i18n';
import { SelfieCapture } from '../features/maintenance/components/SelfieCapture';

const setMediaDevices = (value: unknown) =>
  Object.defineProperty(navigator, 'mediaDevices', { value, configurable: true, writable: true });

beforeEach(async () => {
  await i18n.changeLanguage('es');
});
afterEach(() => {
  setMediaDevices(undefined);
  vi.restoreAllMocks();
});

describe('SelfieCapture', () => {
  it('asks for the front camera and guides the user when permission is denied', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    setMediaDevices({ getUserMedia });
    render(<SelfieCapture onCapture={vi.fn()} />);
    expect(await screen.findByTestId('selfie-permission-denied')).toBeInTheDocument();
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ facingMode: 'user' }) }));
    const fallback = screen.getByTestId('selfie-file-input');
    expect(fallback).toHaveAttribute('capture', 'user');
    expect(fallback).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    expect(fallback).not.toHaveAttribute('multiple');
  });

  it('falls back to the camera input without getUserMedia, with preview and retake', async () => {
    setMediaDevices(undefined);
    const onCapture = vi.fn();
    render(<SelfieCapture onCapture={onCapture} />);
    const input = await screen.findByTestId('selfie-file-input');
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'me.jpg', { type: 'image/jpeg' });
    await act(async () => { fireEvent.change(input, { target: { files: [photo] } }); });
    expect(onCapture).toHaveBeenLastCalledWith(photo);
    expect(screen.getByTestId('selfie-preview')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('selfie-retake'));
    await waitFor(() => expect(onCapture).toHaveBeenLastCalledWith(null));
    expect(screen.queryByTestId('selfie-preview')).not.toBeInTheDocument();
  });

  it('stops the camera when it goes away', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] };
    setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    const { unmount } = render(<SelfieCapture onCapture={vi.fn()} />);
    await screen.findByTestId('selfie-video');
    unmount();
    expect(stop).toHaveBeenCalled();
  });
});
