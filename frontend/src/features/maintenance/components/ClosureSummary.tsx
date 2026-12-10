import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { workOrdersApi } from '../../../lib/api/services';
import { usePermissions } from '../../../lib/auth/usePermissions';
import type { User, WorkOrder, WorkOrderReview, WorkOrderSignature } from '../../../types/domain';
import { canSeeSelfies } from '../reviewRules';

interface ClosureSummaryProps {
  order: WorkOrder;
  signatures: WorkOrderSignature[];
  reviews: WorkOrderReview[];
  users: User[];
}

/**
 * Who approved the closure and when, for everyone who sees the order; the approver's
 * selfie only for owner, ADMIN, SUPERVISOR and WORKSHOP_MANAGER; and the review history.
 */
export const ClosureSummary: React.FC<ClosureSummaryProps> = ({ order, signatures, reviews, users }) => {
  const { t } = useTranslation();
  const permissions = usePermissions();
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);
  const approval = signatures.find((s) => s.type === 'SUPERVISOR' || s.type === 'EXCEPTION');
  const showSelfie = !!approval?.has_selfie && canSeeSelfies(permissions);

  useEffect(() => {
    if (!showSelfie || !approval) return undefined;
    let url: string | null = null;
    let alive = true;
    workOrdersApi
      .getSelfieBlob(approval.id)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setSelfieUrl(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [showSelfie, approval]);

  const name = (id?: number | null) => {
    const found = users.find((u) => u.id === id);
    return found ? `${found.first_name} ${found.last_name ?? ''}`.trim() : t('review.userFallback', { id });
  };

  if (order.status !== 'COMPLETED' && reviews.length === 0) return null;

  return (
    <section className="space-y-3 p-3 rounded-xl border border-border-light bg-surface tabular-nums" data-testid="closure-summary">
      {order.status === 'COMPLETED' && (
        <div className="space-y-2">
          <h4 className="font-bold text-on-surface">{t('review.closureSummary')}</h4>
          <dl className="grid grid-cols-2 gap-2">
            <div>
              <dt className="text-[10px] uppercase text-secondary">{t('review.closedBy')}</dt>
              <dd className="font-semibold">{name(order.closed_by ?? approval?.user_id)}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase text-secondary">{t('review.closedAt')}</dt>
              <dd className="font-semibold">{order.completion_date?.split('T')[0] ?? '—'}</dd>
            </div>
          </dl>
          {order.exceptional_close && (
            <p className="flex gap-2 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t('review.exceptional')}
            </p>
          )}
          {approval?.signature.startsWith('data:image') && (
            <img src={approval.signature} alt={t('review.signature')} className="h-14 border border-border-light rounded bg-white" />
          )}
          {showSelfie && selfieUrl && (
            <figure className="space-y-1" data-testid="approver-selfie">
              <img src={selfieUrl} alt={t('review.approverSelfie')} className="w-28 h-28 object-cover rounded-lg" />
              <figcaption className="text-[10px] text-secondary">{t('review.approverSelfie')}</figcaption>
            </figure>
          )}
        </div>
      )}
      {reviews.length > 0 && (
        <div className="space-y-1">
          <h4 className="font-bold text-on-surface">{t('review.history')}</h4>
          <ul className="space-y-1">
            {reviews.map((r) => (
              <li key={r.id}>
                <span className={r.decision === 'APPROVED' ? 'text-emerald-700 dark:text-emerald-300 font-semibold' : 'text-amber-800 dark:text-amber-300 font-semibold'}>
                  {t(r.decision === 'APPROVED' ? 'review.decisionApproved' : 'review.decisionRejected')}
                </span>{' '}
                · {name(r.reviewer_id)} · {r.created_at.split('T')[0]}
                {r.reason ? `: ${r.reason}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
