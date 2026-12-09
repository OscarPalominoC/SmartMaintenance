import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff, Loader2 } from 'lucide-react';
import { workOrdersApi } from '../../../lib/api/services';
import type { EvidenceStage, WorkOrderEvidence } from '../../../types/domain';
import { EvidenceViewerModal } from './EvidenceViewerModal';

const STAGES: readonly EvidenceStage[] = ['BEFORE', 'AFTER'];

interface EvidenceGalleryProps {
  evidences: WorkOrderEvidence[];
}

type Loaded = Record<number, string | 'error'>;

/**
 * Evidences grouped by stage (C-15). Photos are fetched with the session and shown
 * as blob URLs, revoked when they leave the list or the gallery unmounts.
 */
export const EvidenceGallery: React.FC<EvidenceGalleryProps> = ({ evidences }) => {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded>({});
  const [viewing, setViewing] = useState<number | null>(null);
  const urls = useRef(new Map<number, string>());
  const pending = useRef(new Set<number>());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const live = urls.current;
    return () => {
      alive.current = false;
      live.forEach((url) => URL.revokeObjectURL(url));
      live.clear();
    };
  }, []);

  useEffect(() => {
    const ids = new Set(evidences.map((ev) => ev.id));
    // Revoke the photos that left the list (deleted evidences).
    urls.current.forEach((url, id) => {
      if (!ids.has(id)) {
        URL.revokeObjectURL(url);
        urls.current.delete(id);
      }
    });
    evidences.forEach((ev) => {
      if (urls.current.has(ev.id) || pending.current.has(ev.id)) return;
      pending.current.add(ev.id);
      workOrdersApi
        .getEvidenceBlob(ev)
        .then((blob) => {
          if (!alive.current) return;
          const url = URL.createObjectURL(blob);
          urls.current.set(ev.id, url);
          setLoaded((prev) => ({ ...prev, [ev.id]: url }));
        })
        .catch(() => {
          if (alive.current) setLoaded((prev) => ({ ...prev, [ev.id]: 'error' }));
        })
        .finally(() => pending.current.delete(ev.id));
    });
  }, [evidences]);

  const ordered = STAGES.flatMap((stage) => evidences.filter((ev) => ev.stage === stage));
  const stageLabel = (stage: EvidenceStage) => t(stage === 'BEFORE' ? 'evidences.stageBefore' : 'evidences.stageAfter');

  return (
    <div className="space-y-4">
      {STAGES.map((stage) => {
        const group = evidences.filter((ev) => ev.stage === stage);
        return (
          <section key={stage} data-testid={`evidence-group-${stage}`} aria-labelledby={`evidence-group-${stage}-title`}>
            <h4
              id={`evidence-group-${stage}-title`}
              className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2"
            >
              {stageLabel(stage)} ({group.length})
            </h4>
            {group.length === 0 ? (
              <p className="text-xs text-secondary text-center py-4 italic bg-slate-50 dark:bg-slate-800/30 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                {t('evidences.emptyStage')}
              </p>
            ) : (
              <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {group.map((ev, index) => {
                  const src = loaded[ev.id];
                  return (
                    <li key={ev.id}>
                      <button
                        type="button"
                        onClick={() => setViewing(ordered.findIndex((item) => item.id === ev.id))}
                        className="block w-full aspect-square rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        aria-label={t('evidences.open', { stage: stageLabel(stage), index: index + 1 })}
                        data-testid="evidence-thumb"
                      >
                        {src && src !== 'error' ? (
                          <img
                            src={src}
                            alt={ev.description || t('evidences.photoAlt', { stage: stageLabel(stage), index: index + 1 })}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="w-full h-full flex items-center justify-center text-slate-400">
                            {src === 'error' ? (
                              <ImageOff className="w-5 h-5" aria-label={t('evidences.loadError')} />
                            ) : (
                              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                            )}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      {viewing !== null && ordered[viewing] && (
        <EvidenceViewerModal
          items={ordered.map((ev) => ({
            id: ev.id,
            src: loaded[ev.id] && loaded[ev.id] !== 'error' ? (loaded[ev.id] as string) : null,
            label: `${stageLabel(ev.stage)}${ev.description ? ` · ${ev.description}` : ''}`,
          }))}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
};
