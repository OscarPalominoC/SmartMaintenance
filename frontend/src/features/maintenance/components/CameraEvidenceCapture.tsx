import React, { useState, useRef } from 'react';
import { Camera, Upload, Trash2, CheckCircle2, AlertTriangle, Image as ImageIcon, Loader2 } from 'lucide-react';
import { compressImage, CompressionResult } from '../../../lib/utils/imageCompression';
import { formatBytes } from '../../../lib/utils/formatters';

interface CameraEvidenceCaptureProps {
  onCapture: (evidence: { dataUrl: string; description: string; stage: string }) => Promise<void> | void;
  isLoading?: boolean;
}

export const CameraEvidenceCapture: React.FC<CameraEvidenceCaptureProps> = ({
  onCapture,
  isLoading = false,
}) => {
  const [selectedImage, setSelectedImage] = useState<CompressionResult | null>(null);
  const [stage, setStage] = useState<'ANTES' | 'DURANTE' | 'DESPUÉS'>('ANTES');
  const [description, setDescription] = useState<string>('');
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so same file can be selected again
    e.target.value = '';

    try {
      setIsCompressing(true);
      const result = await compressImage(file, {
        maxDimension: 1600,
        quality: 0.8,
        maxSizeBytes: 1024 * 1024,
        mimeType: 'image/jpeg',
      });
      setSelectedImage(result);
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : 'Error al procesar y comprimir la imagen');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleClear = () => {
    setSelectedImage(null);
    setDescription('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedImage) return;

    const fullDesc = `[${stage}] ${description}`.trim();
    try {
      await onCapture({
        dataUrl: selectedImage.dataUrl,
        description: fullDesc,
        stage,
      });
      handleClear();
    } catch {
      // Upload failed (the parent already showed why): keep the photo for a retry,
      // it may be impossible to take it again (e.g. the "before" state).
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 font-sans" data-testid="camera-evidence-capture">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          Captura y Subida de Evidencia Fotográfica
        </h3>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          Compresión automática &le; 1 MB
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Hidden file inputs */}
      <input
        type="file"
        ref={cameraInputRef}
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
        data-testid="camera-file-input"
      />
      <input
        type="file"
        ref={galleryInputRef}
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        data-testid="gallery-file-input"
      />

      {!selectedImage ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isCompressing}
            onClick={() => cameraInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/20 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-300 transition group"
            data-testid="open-camera-btn"
          >
            {isCompressing ? (
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            ) : (
              <Camera className="w-8 h-8 group-hover:scale-110 transition-transform text-blue-600 dark:text-blue-400" />
            )}
            <span className="text-xs font-bold">Tomar Fotografía (Cámara)</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">Optimizado para smartphone/tablet</span>
          </button>

          <button
            type="button"
            disabled={isCompressing}
            onClick={() => galleryInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300 transition group"
            data-testid="select-gallery-btn"
          >
            {isCompressing ? (
              <Loader2 className="w-8 h-8 animate-spin text-slate-600" />
            ) : (
              <Upload className="w-8 h-8 group-hover:scale-110 transition-transform text-slate-500 dark:text-slate-400" />
            )}
            <span className="text-xs font-bold">Seleccionar Archivo de Galería</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">JPG, PNG, WebP</span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" data-testid="evidence-preview-form">
          <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
            {/* Preview Image */}
            <div className="relative w-full sm:w-48 h-36 bg-slate-200 dark:bg-slate-800 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
              <img
                src={selectedImage.dataUrl}
                alt="Evidencia"
                className="w-full h-full object-cover"
                data-testid="evidence-preview-img"
              />
              <button
                type="button"
                onClick={handleClear}
                className="absolute top-2 right-2 p-1.5 rounded-full bg-red-600 text-white shadow hover:bg-red-700 transition"
                title="Descartar imagen"
                data-testid="remove-evidence-img-btn"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Meta & Compression Stats */}
            <div className="flex-1 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Original</span>
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    {formatBytes(selectedImage.originalSize)}
                  </div>
                </div>
                <div className="p-2 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50">
                  <span className="text-[10px] font-bold text-emerald-600 uppercase">Comprimido (&le; 1MB)</span>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    {formatBytes(selectedImage.compressedSize)} ({selectedImage.width}x{selectedImage.height}px)
                  </div>
                </div>
              </div>

              {/* Stage selector */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Etapa de la Evidencia
                </label>
                <div className="flex gap-2" data-testid="evidence-stage-selector">
                  {(['ANTES', 'DURANTE', 'DESPUÉS'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStage(s)}
                      className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition ${
                        stage === s
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      data-testid={`stage-btn-${s.toLowerCase()}`}
                    >
                      {s === 'ANTES' ? '1. Antes' : s === 'DURANTE' ? '2. Durante' : '3. Después'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Description field */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                  Descripción u Observaciones del Técnico
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Desgaste en rodamientos antes del cambio..."
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  data-testid="evidence-description-input"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={handleClear}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md flex items-center gap-2 transition disabled:opacity-50"
              data-testid="confirm-upload-evidence-btn"
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Confirmar y Subir Evidencia
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
