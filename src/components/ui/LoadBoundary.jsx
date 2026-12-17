import React, { Suspense } from 'react';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

const CENTERED = { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px', padding: '20px', textAlign: 'center', color: 'var(--text-muted)' };
// Waits a moment before it shows, so that a fast load does not flash
const SPINNER = { width: '34px', height: '34px', borderRadius: '50%', border: '3px solid var(--border-glass)', borderTopColor: 'var(--primary)', animation: 'spin 0.8s linear infinite, fadeIn 0.2s ease 0.25s backwards' };

class ErrorCatcher extends React.Component {
  state = { hasFailed: false };

  static getDerivedStateFromError() { return { hasFailed: true }; }

  componentDidCatch(error) { console.error('Screen error:', error); }

  render() { return this.state.hasFailed ? this.props.fallback : this.props.children; }
}

/** Around the screens loaded on demand: a spinner while they come, and a way to try again when they do not. */
export default function LoadBoundary({ children }) {
  const { t } = useTranslation();
  return (
    <ErrorCatcher
      fallback={(
        <div role="alert" style={CENTERED}>
          <span>{t('common.screenFailed')}</span>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <RefreshCw size={15} />
            {t('common.reload')}
          </button>
        </div>
      )}
    >
      <Suspense fallback={<div role="status" aria-label={t('common.processing')} style={CENTERED}><div style={SPINNER} /></div>}>
        {children}
      </Suspense>
    </ErrorCatcher>
  );
}
