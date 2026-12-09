import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, RotateCcw, ShieldAlert } from 'lucide-react';

interface SelfieCaptureProps {
  /** The photo taken, or null when it is discarded to take it again. */
  onCapture: (photo: Blob | null) => void;
}

type CameraState = 'starting' | 'live' | 'denied' | 'unavailable';

/**
 * Approver selfie (C-27): the front camera through getUserMedia, or the device camera
 * input (capture="user") when that is not possible. There is no gallery option.
 */
export const SelfieCapture: React.FC<SelfieCaptureProps> = ({ onCapture }) => {
  const { t } = useTranslation();
  const [state, setState] = useState<CameraState>('starting');
  const [preview, setPreview] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const showPreview = (photo: Blob) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(photo);
    setPreview(previewRef.current);
  };

  const startCamera = async () => {
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!media?.getUserMedia) {
      setState('unavailable');
      return;
    }
    setState('starting');
    try {
      const stream = await media.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      streamRef.current = stream;
      setState('live');
    } catch (error) {
      const name = (error as { name?: string })?.name;
      setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
    }
  };

  useEffect(() => {
    void startCamera();
    return () => {
      stopStream();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
    // Start once; the user restarts it with "retake".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Attach the stream once the <video> exists.
  useEffect(() => {
    if (state === 'live' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play?.()?.catch?.(() => undefined);
    }
  }, [state, preview]);

  const takeFromVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        showPreview(blob);
        stopStream();
        onCapture(blob);
      },
      'image/jpeg',
      0.9,
    );
  };

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const photo = event.target.files?.[0];
    event.target.value = '';
    if (!photo) return;
    showPreview(photo);
    onCapture(photo);
  };

  const retake = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreview(null);
    onCapture(null);
    if (state === 'live' || state === 'starting') void startCamera();
  };

  const useDeviceCamera = state === 'denied' || state === 'unavailable';

  return (
    <div className="space-y-3" data-testid="selfie-capture">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="user"
        onChange={handleFile}
        className="hidden"
        data-testid="selfie-file-input"
      />

      {preview ? (
        <div className="space-y-2">
          <img
            src={preview}
            alt={t('selfie.previewAlt')}
            className="w-40 h-40 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
            data-testid="selfie-preview"
          />
          <button
            type="button"
            onClick={retake}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
            data-testid="selfie-retake"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {t('selfie.retake')}
          </button>
        </div>
      ) : state === 'live' ? (
        <div className="space-y-2">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label={t('selfie.videoLabel')}
            className="w-56 h-56 object-cover rounded-xl bg-slate-900 -scale-x-100"
            data-testid="selfie-video"
          />
          <button
            type="button"
            onClick={takeFromVideo}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2"
            data-testid="selfie-take"
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            {t('selfie.take')}
          </button>
        </div>
      ) : useDeviceCamera ? (
        <div className="space-y-2">
          <p
            role="alert"
            className="text-xs p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 flex gap-2"
            data-testid={state === 'denied' ? 'selfie-permission-denied' : 'selfie-unavailable'}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            {t(state === 'denied' ? 'selfie.denied' : 'selfie.unavailable')}
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2"
            data-testid="selfie-device-camera"
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            {t('selfie.useDeviceCamera')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void startCamera()}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white flex items-center gap-2"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          {t('selfie.start')}
        </button>
      )}
    </div>
  );
};
