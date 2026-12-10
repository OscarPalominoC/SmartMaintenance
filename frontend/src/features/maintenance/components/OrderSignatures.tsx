import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SignaturePad } from '../../../components/forms/SignaturePad';
import { Input } from '../../../components/ui/Input';
import { enumLabel, formatDate } from '../../../lib/utils/formatters';
import type { SignatureCreatePayload, User, WorkOrderSignature } from '../../../types/domain';

export const SIGNER_NAME_MIN = 3;
export const SIGNER_NAME_MAX = 150;
export const SIGNER_DOCUMENT_MIN = 3;
export const SIGNER_DOCUMENT_MAX = 30;

type SignTab = 'TECHNICIAN' | 'CLIENT';

interface SignPanelProps {
  /** A second CLIENT signature is refused by the server, so the tab goes away. */
  hasClientSignature: boolean;
  onSubmit: (payload: SignatureCreatePayload) => void | Promise<void>;
  onCancel: () => void;
}

/** "My signature" and "Client signature" (name and document first, then the pad) for the assigned technician (C-30). */
export const SignPanel: React.FC<SignPanelProps> = ({ hasClientSignature, onSubmit, onCancel }) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<SignTab>('TECHNICIAN');
  const [name, setName] = useState('');
  const [document, setDocument] = useState('');

  const trimmedName = name.trim();
  const trimmedDocument = document.trim();
  const identityValid =
    trimmedName.length >= SIGNER_NAME_MIN &&
    trimmedName.length <= SIGNER_NAME_MAX &&
    trimmedDocument.length >= SIGNER_DOCUMENT_MIN &&
    trimmedDocument.length <= SIGNER_DOCUMENT_MAX;

  const tabs: SignTab[] = hasClientSignature ? ['TECHNICIAN'] : ['TECHNICIAN', 'CLIENT'];

  const save = (signature: string) =>
    onSubmit(
      tab === 'TECHNICIAN'
        ? { type: 'TECHNICIAN', signature }
        : { type: 'CLIENT', signature, signer_name: trimmedName, signer_document: trimmedDocument },
    );

  return (
    <div className="space-y-3" data-testid="sign-panel">
      <div role="tablist" aria-label={t('workOrders.signatures.tabsLabel')} className="flex gap-1 border-b border-border-light">
        {tabs.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`sign-tab-${value}`}
            aria-selected={tab === value}
            aria-controls="sign-tab-panel"
            data-testid={`sign-tab-${value}`}
            onClick={() => setTab(value)}
            className={`px-3 py-2 text-xs font-semibold border-b-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              tab === value ? 'border-primary text-primary dark:text-brand-300' : 'border-transparent text-secondary hover:text-on-surface'
            }`}
          >
            {t(value === 'TECHNICIAN' ? 'workOrders.signatures.mine' : 'workOrders.signatures.client')}
          </button>
        ))}
      </div>

      <div id="sign-tab-panel" role="tabpanel" aria-labelledby={`sign-tab-${tab}`} className="space-y-3">
        {tab === 'CLIENT' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="signer-name"
              label={t('workOrders.signatures.signerName')}
              value={name}
              maxLength={SIGNER_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              data-testid="signer-name"
            />
            <Input
              id="signer-document"
              label={t('workOrders.signatures.signerDocument')}
              value={document}
              maxLength={SIGNER_DOCUMENT_MAX}
              onChange={(e) => setDocument(e.target.value)}
              autoComplete="off"
              data-testid="signer-document"
            />
          </div>
        )}

        {tab === 'CLIENT' && !identityValid ? (
          <p role="status" className="text-xs text-secondary" data-testid="signer-identity-hint">
            {t('workOrders.signatures.identityHint', {
              nameMin: SIGNER_NAME_MIN,
              docMin: SIGNER_DOCUMENT_MIN,
            })}
          </p>
        ) : (
          <SignaturePad
            title={t(tab === 'TECHNICIAN' ? 'review.signatureTechnician' : 'review.signatureClient')}
            onSave={save}
            onCancel={onCancel}
          />
        )}
      </div>
    </div>
  );
};

interface SignatureListProps {
  signatures: WorkOrderSignature[];
  users: User[];
}

/** The signatures of an order; a CLIENT one reads "Signed by X (doc) - registered by Y". */
export const SignatureList: React.FC<SignatureListProps> = ({ signatures, users }) => {
  const { t } = useTranslation();
  const registrar = (id: number) => {
    const found = users.find((u) => u.id === id);
    return found ? `${found.first_name} ${found.last_name ?? ''}`.trim() : t('review.userFallback', { id });
  };

  if (signatures.length === 0) {
    return <p className="col-span-3 text-xs text-secondary text-center py-6 italic">{t('workOrders.signatures.empty')}</p>;
  }

  return (
    <>
      {signatures.map((sig) => (
        <div key={sig.id} className="border border-border-light rounded-lg p-2.5 bg-surface text-center space-y-1" data-testid="signature-card">
          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary dark:text-brand-300">
            {enumLabel(sig.type)}
          </span>
          <div className="h-16 flex items-center justify-center border border-dashed border-border-light rounded bg-white">
            {sig.signature.startsWith('data:image') ? (
              <img src={sig.signature} alt={t('workOrders.signatures.imageAlt')} className="max-h-14 max-w-full" />
            ) : (
              <span className="font-mono text-[10px] text-secondary">{t('workOrders.signatures.validated')}</span>
            )}
          </div>
          {sig.type === 'CLIENT' && sig.signer_name && (
            <span className="text-[11px] text-on-surface block" data-testid="signature-signer">
              {t('workOrders.signatures.signedBy', {
                name: sig.signer_name,
                document: sig.signer_document ?? '—',
                registrar: registrar(sig.user_id),
              })}
            </span>
          )}
          <span className="text-[10px] text-secondary block">{formatDate(sig.signed_at)}</span>
        </div>
      ))}
    </>
  );
};
