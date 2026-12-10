import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { SignaturePad } from '../../../components/forms/SignaturePad';
import { workOrdersApi } from '../../../lib/api/services';
import { useApiErrorToast } from '../../../lib/api/apiErrors';
import { useToast } from '../../../app/providers/ToastProvider';
import { useAuth } from '../../../app/providers/AuthProvider';
import { usePermissions } from '../../../lib/auth/usePermissions';
import type {
  WorkOrder,
  WorkOrderActivity,
  WorkOrderApproval,
  WorkOrderEvidence,
  WorkOrderReview,
} from '../../../types/domain';
import { formatDate } from '../../../lib/utils/formatters';
import { EvidenceGallery } from './EvidenceGallery';
import { SelfieCapture } from './SelfieCapture';
import { canCloseByException, canReviewOrder } from '../reviewRules';

const REASON_MIN = 10;
const REASON_MAX = 500;
const JUSTIFICATION_MIN = 20;
const STALE_PHOTO_MINUTES = 1440;

type Mode = 'summary' | 'approve' | 'reject' | 'exception';

interface ReviewWorkOrderModalProps {
  order: WorkOrder;
  onClose: () => void;
  /** The order after the decision (COMPLETED or back to IN_PROGRESS). */
  onDone: (order: WorkOrder) => void;
}

/** A pad data URL (PNG) as the Blob the approval endpoint receives. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, encoded = ''] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'image/png';
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Closure review (C-27): the reviewer sees the start/end photos and the activities,
 * then approves with signature + selfie or rejects with a reason. The owner or an
 * admin may close without a selfie when no camera works.
 */
export const ReviewWorkOrderModal: React.FC<ReviewWorkOrderModalProps> = ({ order, onClose, onDone }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const permissions = usePermissions();
  const showApiError = useApiErrorToast();
  const { success } = useToast();
  const [mode, setMode] = useState<Mode>('summary');
  const [evidences, setEvidences] = useState<WorkOrderEvidence[]>([]);
  const [activities, setActivities] = useState<WorkOrderActivity[]>([]);
  const [reviews, setReviews] = useState<WorkOrderReview[]>([]);
  const [signature, setSignature] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<Blob | null>(null);
  const [consent, setConsent] = useState(false);
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [justification, setJustification] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const isReviewer = canReviewOrder(user, order, permissions.hasRole);
  const mayException = canCloseByException(permissions);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([
      workOrdersApi.getEvidences(order.id),
      workOrdersApi.getActivities(order.id),
      workOrdersApi.getReviews(order.id),
    ]).then(([evs, acts, revs]) => {
      if (!alive) return;
      if (evs.status === 'fulfilled') setEvidences(evs.value);
      if (acts.status === 'fulfilled') setActivities(acts.value);
      if (revs.status === 'fulfilled') setReviews(revs.value);
    });
    return () => {
      alive = false;
    };
  }, [order.id]);

  /** One request at a time, even on a double click. */
  const send = async <T extends WorkOrder>(request: () => Promise<T>, message: string | ((updated: T) => string)) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const updated = await request();
      success(typeof message === 'function' ? message(updated) : message);
      onDone(updated);
    } catch (err) {
      showApiError(err);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  /** C-28: a preventive order also says when the next maintenance is. */
  const approvedMessage = (updated: WorkOrderApproval) =>
    updated.next_maintenance
      ? t('review.approvedNext', { date: formatDate(updated.next_maintenance.scheduled_date) })
      : t('review.approved');

  const trimmedReason = reason.trim();
  const reasonOk = trimmedReason.length >= REASON_MIN && trimmedReason.length <= REASON_MAX;
  const justificationOk = justification.trim().length >= JUSTIFICATION_MIN;
  const rejections = reviews.filter((r) => r.decision === 'REJECTED');

  const signatureBlock = (
    <div className="space-y-2">
      <h4 className="text-xs font-bold text-slate-700 dark:text-bone-300">{t('review.signature')}</h4>
      {signature ? (
        <div className="flex items-center gap-3">
          <img src={signature} alt={t('review.signatureDone')} className="h-16 border border-slate-200 rounded bg-white" />
          <button
            type="button"
            onClick={() => setSignature(null)}
            className="text-xs font-semibold text-red-600 dark:text-red-300 hover:underline"
            data-testid="review-clear-signature"
          >
            {t('review.clearSignature')}
          </button>
        </div>
      ) : (
        <SignaturePad onSave={setSignature} onCancel={() => setSignature(null)} title={t('review.signature')} />
      )}
    </div>
  );

  // Photos from the device picker, or taken more than a day before the upload, deserve a second look (C-40).
  const needsPhotoWarning = evidences.some((e) => e.source === 'FALLBACK' || (e.exif_age_minutes ?? 0) > STALE_PHOTO_MINUTES);

  return (
    <Modal
      isOpen
      onClose={busy ? () => undefined : onClose}
      title={t('review.title')}
      description={t('review.subtitle', { id: order.id })}
      size="xl"
      dataTestId="review-wo-modal"
    >
      <div className="space-y-5 text-xs">
        <section className="space-y-2">
          <h4 className="font-bold text-slate-700 dark:text-bone-300 uppercase tracking-wider">{t('review.evidences')}</h4>
          {needsPhotoWarning && (
            <p
              role="status"
              className="flex gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300"
              data-testid="review-photo-warning"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('review.photoWarning')}
            </p>
          )}
          <EvidenceGallery evidences={evidences} />
        </section>

        <section className="space-y-2">
          <h4 className="font-bold text-slate-700 dark:text-bone-300 uppercase tracking-wider">{t('review.activities')}</h4>
          {activities.length === 0 ? (
            <p className="text-secondary italic">{t('review.noActivities')}</p>
          ) : (
            <ul className="space-y-1">
              {activities.map((activity) => (
                <li key={activity.id} className="flex items-center gap-2">
                  {activity.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  )}
                  <span>{activity.description}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {rejections.length > 0 && (
          <section className="space-y-1">
            <h4 className="font-bold text-slate-700 dark:text-bone-300 uppercase tracking-wider">{t('review.history')}</h4>
            <ul className="space-y-1">
              {rejections.map((r) => (
                <li key={r.id} className="text-amber-800 dark:text-amber-300">
                  {t('review.decisionRejected')}: {r.reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        {mode === 'summary' && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {isReviewer && (
              <>
                <Button variant="primary" onClick={() => setMode('approve')} data-testid="review-choose-approve">
                  {t('review.chooseApprove')}
                </Button>
                <Button variant="outline" onClick={() => setMode('reject')} data-testid="review-choose-reject">
                  {t('review.chooseReject')}
                </Button>
              </>
            )}
            {mayException && (
              <Button variant="outline" onClick={() => setMode('exception')} data-testid="review-exception-toggle">
                {t('review.exceptionToggle')}
              </Button>
            )}
          </div>
        )}

        {mode === 'approve' && (
          <section className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            {signatureBlock}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 dark:text-bone-300">{t('review.selfie')}</h4>
              <p className="text-[11px] text-slate-500 dark:text-bone-400" data-testid="selfie-consent">
                {t('review.consent')}
              </p>
              <SelfieCapture onCapture={setSelfie} />
              <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-bone-300">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary dark:text-brand-300 focus:ring-primary"
                  data-testid="selfie-consent-checkbox"
                />
                <span>
                  {t('review.consentAccept')}{' '}
                  <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-primary dark:text-brand-300 underline">
                    {t('privacy.linkText')}
                  </Link>
                  .
                </span>
              </label>
              {!mayException && <p className="text-[11px] text-slate-500 dark:text-bone-400">{t('review.noCameraHelp')}</p>}
            </div>
            <label className="block space-y-1">
              <span className="font-semibold">{t('review.notes')}</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
                rows={2}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2"
              />
            </label>
            {!(signature && selfie && consent) && <p className="text-amber-700 dark:text-amber-300">{t('review.approveHint')}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setMode('summary')} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={!signature || !selfie || !consent || busy}
                isLoading={busy}
                onClick={() =>
                  signature && selfie && consent &&
                  send(() => workOrdersApi.approve(order.id, dataUrlToBlob(signature), selfie, notes), approvedMessage)
                }
                data-testid="review-approve-btn"
              >
                {t('review.approve')}
              </Button>
            </div>
          </section>
        )}

        {mode === 'reject' && (
          <section className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block space-y-1">
              <span className="font-semibold">{t('review.reasonLabel')}</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={REASON_MAX}
                rows={3}
                aria-describedby="review-reason-hint"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2"
                data-testid="review-reject-reason"
              />
              <span id="review-reason-hint" className="text-[11px] text-slate-500 dark:text-bone-400">
                {t('review.reasonHint')} ({trimmedReason.length}/{REASON_MAX})
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setMode('summary')} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={!reasonOk || busy}
                isLoading={busy}
                onClick={() => send(() => workOrdersApi.reject(order.id, trimmedReason), t('review.rejected'))}
                data-testid="review-reject-btn"
              >
                {t('review.reject')}
              </Button>
            </div>
          </section>
        )}

        {mode === 'exception' && (
          <section className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="flex gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('review.exceptionHelp')}
            </p>
            {signatureBlock}
            <label className="block space-y-1">
              <span className="font-semibold">{t('review.justification')}</span>
              <textarea
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                maxLength={1000}
                rows={3}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2"
                data-testid="review-exception-justification"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setMode('summary')} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={!signature || !justificationOk || busy}
                isLoading={busy}
                onClick={() =>
                  signature &&
                  send(
                    () => workOrdersApi.approveException(order.id, dataUrlToBlob(signature), justification.trim()),
                    approvedMessage,
                  )
                }
                data-testid="review-exception-btn"
              >
                {t('review.exceptionApprove')}
              </Button>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
};
