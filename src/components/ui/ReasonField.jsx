import React, { useId } from 'react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

/** Why recorded money is changed or deleted: required, and kept in the audit log. */
export default function ReasonField({ value, onChange }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div style={{ margin: '0 0 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <label htmlFor={id} style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-main)' }}>{t('auditLog.reasonLabel')}</label>
      <textarea
        id={id}
        rows={2}
        required
        maxLength={300}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('auditLog.reasonPlaceholder')}
        className="form-textarea"
        style={{ width: '100%', minHeight: '56px', padding: '8px 10px', boxSizing: 'border-box', resize: 'none', fontFamily: 'inherit', fontSize: '0.84rem' }}
      />
    </div>
  );
}
