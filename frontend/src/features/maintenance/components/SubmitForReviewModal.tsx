import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { SignaturePad } from '../../../components/forms/SignaturePad';
import { workOrdersApi } from '../../../lib/api/services';
import { useApiErrorToast } from '../../../lib/api/apiErrors';
import type { WorkOrder } from '../../../types/domain';

interface SubmitForReviewModalProps {
  order: WorkOrder;
  onClose: () => void;
  onDone: (updated: WorkOrder) => void;
}

/**
 * "I finished": the assigned executor (field technician or operator) signs that the work is
 * done and the order goes to review in one request. A supervisor or workshop manager then
 * approves it with their signature and selfie, or sends it back with an observation.
 */
export const SubmitForReviewModal: React.FC<SubmitForReviewModalProps> = ({ order, onClose, onDone }) => {
  const { t } = useTranslation();
  const showApiError = useApiErrorToast();
  const [signature, setSignature] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!signature || sending) return;
    setSending(true);
    try {
      onDone(await workOrdersApi.submit(order.id, signature));
    } catch (err) {
      showApiError(err);
      setSending(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t('review.submitTitle', { id: order.id })}>
      <div className="space-y-4" data-testid="submit-review-modal">
        <p className="text-sm text-secondary dark:text-bone-300">{t('review.submitHelp')}</p>
        {signature ? (
          <div className="space-y-2">
            <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300" data-testid="submit-signature-done">
              {t('review.signatureDone')}
            </p>
            <Button variant="outline" size="sm" onClick={() => setSignature('')}>
              {t('review.clearSignature')}
            </Button>
          </div>
        ) : (
          <SignaturePad title={t('review.executorSignature')} onSave={setSignature} onCancel={() => setSignature('')} />
        )}
        {!signature && (
          <p id="submit-signature-hint" className="text-xs text-amber-700 dark:text-amber-300">
            {t('review.signatureRequired')}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-border-light dark:border-border-dark">
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={() => void send()}
            isLoading={sending}
            disabled={!signature}
            aria-describedby={signature ? undefined : 'submit-signature-hint'}
            data-testid="submit-review-confirm"
          >
            {t('review.submitAction')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
