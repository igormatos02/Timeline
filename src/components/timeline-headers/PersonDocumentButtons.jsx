import React from 'react';
import { FileCheck, Printer } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

/**
 * Documents of the person chosen in a header: the printable history and the clearance certificate. The
 * clearance is only given when the person owes nothing on the whole board (`hasOpenDebt`).
 */
export default function PersonDocumentButtons({ onOpenHistory, onOpenClearance, hasOpenDebt = false }) {
  const { t } = useTranslation();
  return (
    <>
      {onOpenHistory && (
        <button
          type="button"
          id="individual-print-history"
          className="btn btn-secondary btn-sm"
          onClick={onOpenHistory}
          title={t('individualHeader.printHistory')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Printer size={14} />
          <span>{t('individualHeader.printHistory')}</span>
        </button>
      )}
      {onOpenClearance && (
        <button
          type="button"
          id="individual-get-clearance"
          className="btn btn-primary btn-sm"
          onClick={onOpenClearance}
          disabled={hasOpenDebt}
          title={hasOpenDebt ? t('individualHeader.getClearanceDisabled') : t('individualHeader.getClearance')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            opacity: hasOpenDebt ? 0.5 : 1,
            cursor: hasOpenDebt ? 'not-allowed' : 'pointer'
          }}
        >
          <FileCheck size={14} />
          <span>{t('individualHeader.getClearance')}</span>
        </button>
      )}
    </>
  );
}
