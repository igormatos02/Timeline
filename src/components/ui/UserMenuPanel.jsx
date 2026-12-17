import React from 'react';
import { LogOut, Settings } from 'lucide-react';
import { TimelineColor } from '../../enums/index.js';
import { isGlobalTenant } from '../../constants/tenant.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

/** Dropdown of the user button (workspace header and hub): who is signed in, account settings and logout. */
export default function UserMenuPanel({ currentUser, onClose, onRequestLogout }) {
  const { t } = useTranslation();

  return (
    <div
      style={{
        position: 'absolute',
        top: 'calc(100% + 8px)',
        right: 0,
        width: '210px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border-glass-glow)',
        borderRadius: '12px',
        boxShadow: 'var(--shadow-lg), var(--shadow-glow)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        padding: '6px',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: '3px'
      }}
    >
      {/* User Info Header */}
      <div style={{ padding: '6px 8px 6px 8px' }}>
        <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-main)', lineHeight: 1.2 }}>
          {currentUser?.name || currentUser?.email || ''}
        </div>
        {!isGlobalTenant(currentUser?.tenantId, currentUser?.tenantName) ? (
          <div style={{ fontSize: '0.68rem', color: 'var(--text-dim)', marginTop: '2px' }}>
            {currentUser.tenantName}
          </div>
        ) : currentUser?.email ? (
          <div style={{ fontSize: '0.68rem', color: 'var(--text-dim)', marginTop: '2px' }}>
            {currentUser.email}
          </div>
        ) : null}
      </div>

      <div style={{ height: '1px', background: 'var(--border-glass)', margin: '2px 0' }} />

      {/* Option: Definições de Conta */}
      <button
        type="button"
        onClick={onClose}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '9px',
          padding: '8px 10px',
          borderRadius: '8px',
          background: 'transparent',
          border: 'none',
          color: 'var(--text-main)',
          fontSize: '0.8rem',
          fontWeight: '600',
          cursor: 'pointer',
          textAlign: 'left',
          width: '100%',
          transition: 'background 0.15s ease'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = `${TimelineColor.PRIMARY}1f`;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
        }}
      >
        <Settings size={15} style={{ color: 'var(--primary-light)' }} />
        <span>{t('header.accountSettings')}</span>
      </button>

      <div style={{ height: '1px', background: 'var(--border-glass)', margin: '2px 0' }} />

      {/* Option: Sair (Logout) */}
      <button
        type="button"
        onClick={onRequestLogout}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '9px',
          padding: '8px 10px',
          borderRadius: '8px',
          background: 'transparent',
          border: 'none',
          color: TimelineColor.DANGER,
          fontSize: '0.8rem',
          fontWeight: '600',
          cursor: 'pointer',
          textAlign: 'left',
          width: '100%',
          transition: 'background 0.15s ease'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = `${TimelineColor.DANGER}1f`;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
        }}
      >
        <LogOut size={15} style={{ color: TimelineColor.DANGER }} />
        <span>{t('header.logout')}</span>
      </button>
    </div>
  );
}
