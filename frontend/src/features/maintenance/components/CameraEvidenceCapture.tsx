import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Camera, CheckCircle2, Loader2, Trash2, Upload, X } from 'lucide-react';
import { compressImage } from '../../../lib/utils/imageCompression';
import type { EvidenceSource, EvidenceStage } from '../../../types/domain';

/** C-15: 1 to 10 photos per stage; the server enforces the same limits. */
export const MAX_EVIDENCES_PER_STAGE = 10;
/** Size the server accepts for each original photo (EVIDENCE_MAX_BYTES). */
export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
/** A larger photo is downscaled on the device to this longest side before sending. */
const DOWNSCALE_SIDE = 2048;

const STAGES: readonly EvidenceStage[] = ['BEFORE', 'AFTER'];
/** The formats the server converts; anything else (HEIC, GIF...) would fail the whole batch. */
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPT = ACCEPTED_TYPES.join(',');

interface QueuedPhoto {
  key: string;
  file: Blob;
  preview: string;
  source: EvidenceSource;
}

type LiveState = 'off' | 'starting' | 'on';

interface CameraEvidenceCaptureProps {
  /** Photos already uploaded per stage. */
  counts: Record<EvidenceStage, number>;
  /**
   * Uploads the queued photos of a stage; rejects to keep them queued for a retry.
   * `source` is LIVE only when every photo came from the in-app camera (C-40).
   */
  onUpload: (stage: EvidenceStage, files: Blob[], source: EvidenceSource) => Promise<void>;
  isLoading?: boolean;
}

/** Downscale only when the original would exceed the server limit; otherwise send it as taken. */
async function prepare(file: File): Promise<Blob | null> {
  if (file.size <= MAX_EVIDENCE_BYTES) return file;
  try {
    const result = await compressImage(file, {
      maxDimension: DOWNSCALE_SIDE,
      quality: 0.9,
      maxSizeBytes: MAX_EVIDENCE_BYTES,
      mimeType: 'image/jpeg',
    });
    return result.blob.size <= MAX_EVIDENCE_BYTES ? new File([result.blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : null;
  } catch {
    return null;
  }
}

export const CameraEvidenceCapture: React.FC<CameraEvidenceCaptureProps> = ({ counts, onUpload, isLoading = false }) => {
  const { t } = useTranslation();
  const [stage, setStage] = useState<EvidenceStage>('BEFORE');
  const [queues, setQueues] = useState<Record<EvidenceStage, QueuedPhoto[]>>({ BEFORE: [], AFTER: [] });
  const [errors, setErrors] = useState<string[]>([]);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const previews = useRef(new Set<string>());
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState<LiveState>('off');
  const [videoReady, setVideoReady] = useState(false);
  const [pickerFallback, setPickerFallback] = useState(false);
  const mounted = useRef(true);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  // Every preview URL is revoked when the component goes away.
  useEffect(() => {
    const urls = previews.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
      stopStream();
    };
  }, []);

  // Attach the stream once the <video> exists.
  useEffect(() => {
    if (live === 'on' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play?.()?.catch?.(() => undefined);
    }
  }, [live]);

  const release = (items: QueuedPhoto[]) => {
    items.forEach((item) => {
      URL.revokeObjectURL(item.preview);
      previews.current.delete(item.preview);
    });
  };

  const queue = queues[stage];
  const used = counts[stage] + queue.length;
  const busy = isLoading || isUploading;

  const enqueue = async (picked: File[], source: EvidenceSource) => {
    if (picked.length === 0) return;
    const problems: string[] = [];
    const room = Math.max(0, MAX_EVIDENCES_PER_STAGE - used);
    const accepted: QueuedPhoto[] = [];
    let overLimit = 0;
    setIsPreparing(true);
    try {
      for (const file of picked) {
        // Some Android cameras report no type: let those through, the server reads the bytes.
        if (file.type !== '' && !ACCEPTED_TYPES.includes(file.type)) {
          problems.push(t('evidences.notImage', { name: file.name }));
          continue;
        }
        if (accepted.length >= room) {
          overLimit += 1;
          continue;
        }
        const ready = await prepare(file);
        if (!ready) {
          problems.push(t('evidences.tooLarge', { name: file.name, mb: MAX_EVIDENCE_BYTES / (1024 * 1024) }));
          continue;
        }
        const preview = URL.createObjectURL(ready);
        previews.current.add(preview);
        accepted.push({ key: `${Date.now()}-${accepted.length}-${file.name}`, file: ready, preview, source });
      }
    } finally {
      setIsPreparing(false);
    }
    if (overLimit > 0) problems.push(t('evidences.limitReached', { max: MAX_EVIDENCES_PER_STAGE, count: overLimit }));
    setErrors(problems);
    if (accepted.length) setQueues((prev) => ({ ...prev, [stage]: [...prev[stage], ...accepted] }));
  };

  // Photos from the device pickers may come from the gallery, so they count as FALLBACK.
  const handleFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = ''; // the same photo can be picked again
    return enqueue(picked, 'FALLBACK');
  };

  // Rear camera through getUserMedia; without it, or when it is refused, the device picker.
  const openCamera = async () => {
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!media?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    setLive('starting');
    setPickerFallback(false);
    setVideoReady(false);
    try {
      const stream = await media.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setLive('on');
    } catch {
      if (!mounted.current) return;
      setLive('off');
      setErrors([t('evidences.cameraUnavailable')]);
      setPickerFallback(true);
    }
  };

  const closeCamera = () => {
    stopStream();
    setLive('off');
    setVideoReady(false);
  };

  const takeFromVideo = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        void enqueue([new File([blob], `live-${Date.now()}.jpg`, { type: 'image/jpeg' })], 'LIVE');
      },
      'image/jpeg',
      0.9,
    );
  };

  const removeQueued = (key: string) => {
    setQueues((prev) => {
      const gone = prev[stage].filter((item) => item.key === key);
      release(gone);
      return { ...prev, [stage]: prev[stage].filter((item) => item.key !== key) };
    });
  };

  const clearQueue = () => {
    release(queue);
    setQueues((prev) => ({ ...prev, [stage]: [] }));
    setErrors([]);
  };

  const handleUpload = async () => {
    if (queue.length === 0 || busy) return;
    const uploading = queue;
    setIsUploading(true);
    try {
      const source: EvidenceSource = uploading.every((item) => item.source === 'LIVE') ? 'LIVE' : 'FALLBACK';
      await onUpload(stage, uploading.map((item) => item.file), source);
      release(uploading);
      setQueues((prev) => ({ ...prev, [stage]: prev[stage].filter((item) => !uploading.includes(item)) }));
      setErrors([]);
    } catch {
      // The parent already showed why: keep the photos, the "before" state may be gone.
    } finally {
      setIsUploading(false);
    }
  };

  const stageLabel = (value: EvidenceStage) => t(value === 'BEFORE' ? 'evidences.stageBefore' : 'evidences.stageAfter');
  const full = used >= MAX_EVIDENCES_PER_STAGE;

  return (
    <div
      className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 font-sans"
      data-testid="camera-evidence-capture"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-800 dark:text-bone-200 flex items-center gap-2">
          <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          {t('evidences.title')}
        </h3>
        <span
          className={`text-xs font-bold px-2 py-0.5 rounded-full ${full ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-bone-300'}`}
          aria-label={t('evidences.counterLabel')}
          data-testid="evidence-stage-counter"
        >
          {t('evidences.counter', { count: used, max: MAX_EVIDENCES_PER_STAGE })}
        </span>
      </div>

      <fieldset>
        <legend className="block text-[11px] font-bold text-slate-600 dark:text-bone-400 mb-1">{t('evidences.stage')}</legend>
        <div className="flex gap-2" role="radiogroup" data-testid="evidence-stage-selector">
          {STAGES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={stage === value}
              onClick={() => {
                setStage(value);
                setErrors([]);
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition ${
                stage === value
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-bone-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              data-testid={`stage-btn-${value === 'BEFORE' ? 'before' : 'after'}`}
            >
              {stageLabel(value)} ({counts[value]})
            </button>
          ))}
        </div>
      </fieldset>

      {errors.length > 0 && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs space-y-1"
        >
          {errors.map((message, index) => (
            <p key={index} className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{message}</span>
            </p>
          ))}
        </div>
      )}

      {pickerFallback && (
        <button
          type="button"
          onClick={() => {
            setPickerFallback(false);
            cameraInputRef.current?.click();
          }}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white dark:text-bone flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          data-testid="open-picker-fallback-btn"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          {t('evidences.openPicker')}
        </button>
      )}

      <input
        type="file"
        ref={cameraInputRef}
        accept={ACCEPT}
        capture="environment"
        onChange={handleFiles}
        className="hidden"
        data-testid="camera-file-input"
      />
      <input
        type="file"
        ref={galleryInputRef}
        accept={ACCEPT}
        multiple
        onChange={handleFiles}
        className="hidden"
        data-testid="gallery-file-input"
      />

      {live === 'on' && (
        <div className="space-y-2" data-testid="live-camera">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(event) => setVideoReady(event.currentTarget.videoWidth > 0)}
            aria-label={t('evidences.videoLabel')}
            className="w-full max-h-72 object-cover rounded-xl bg-slate-900"
            data-testid="live-camera-video"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={takeFromVideo}
              disabled={isPreparing || busy || full || !videoReady}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white dark:text-bone flex items-center gap-2 disabled:opacity-50"
              data-testid="live-camera-take"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              {t('evidences.capture')}
            </button>
            <button
              type="button"
              onClick={closeCamera}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-bone-300 flex items-center gap-2"
              data-testid="live-camera-close"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              {t('evidences.closeCamera')}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={isPreparing || busy || full || live !== 'off'}
          onClick={() => void openCamera()}
          className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-300 transition disabled:opacity-50"
          data-testid="open-camera-btn"
        >
          {isPreparing ? <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" /> : <Camera className="w-7 h-7" aria-hidden="true" />}
          <span className="text-xs font-bold">{t('evidences.takePhoto')}</span>
        </button>
        <button
          type="button"
          disabled={isPreparing || busy || full}
          onClick={() => galleryInputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-bone-300 transition disabled:opacity-50"
          data-testid="select-gallery-btn"
        >
          <Upload className="w-7 h-7" aria-hidden="true" />
          <span className="text-xs font-bold">{t('evidences.fromGallery')}</span>
        </button>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-bone-400">{t('evidences.formats')}</p>

      {queue.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-[11px] font-bold text-slate-600 dark:text-bone-400 uppercase">{t('evidences.queued')}</h4>
          <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {queue.map((item, index) => (
              <li
                key={item.key}
                className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                data-testid="queued-evidence"
              >
                <img src={item.preview} alt={t('evidences.queuedAlt', { index: index + 1 })} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => removeQueued(item.key)}
                  disabled={busy}
                  className="absolute top-1 right-1 p-1 rounded-full bg-red-600 text-white shadow hover:bg-red-700 disabled:opacity-50"
                  aria-label={t('evidences.removeQueued', { index: index + 1 })}
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={clearQueue}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-bone-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              {t('evidences.clearQueue')}
            </button>
            <button
              type="button"
              onClick={handleUpload}
              disabled={busy}
              aria-busy={busy}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md flex items-center gap-2 transition disabled:opacity-50"
              data-testid="confirm-upload-evidence-btn"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
              {busy ? t('evidences.uploading', { count: queue.length }) : t('evidences.upload', { count: queue.length })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
