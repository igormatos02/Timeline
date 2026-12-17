import { StrictMode, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { LanguageProvider } from './i18n/LanguageContext.jsx'
import { ToastProvider } from './context/ToastContext.jsx'
import TitleTooltips from './components/ui/TitleTooltips.jsx'
import LoadBoundary from './components/ui/LoadBoundary.jsx'
import { getLegalPage, receiptCodeFromPath } from './app/publicPages.js'
import { reloadOnStaleVersion } from './app/staleVersionReload.js'

reloadOnStaleVersion()

const legalPageOf = (name) => lazy(() => import('./components/legal/LegalPages.jsx').then((pages) => ({ default: pages[name] })))
const PrivacyPolicyPage = legalPageOf('PrivacyPolicyPage')
const DeleteAccountPage = legalPageOf('DeleteAccountPage')
const TermsPage = legalPageOf('TermsPage')
const DataProcessingAgreementPage = legalPageOf('DataProcessingAgreementPage')
const ReceiptVerifyPage = lazy(() => import('./components/receipts/ReceiptVerifyPage.jsx'))

// Public legal pages (privacy policy, account deletion, terms, data processing agreement) are served by the same app, outside the workspace
const legalPage = getLegalPage(window.location.pathname)
// Public receipt verification (/recibo/<code>), opened from a receipt's QR code or e-mail
const receiptCode = receiptCodeFromPath(window.location.pathname)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
      <TitleTooltips />
      <LoadBoundary>
        {receiptCode !== null ? <ReceiptVerifyPage initialCode={receiptCode} />
          : legalPage === 'privacy' ? <PrivacyPolicyPage />
          : legalPage === 'deleteAccount' ? <DeleteAccountPage />
          : legalPage === 'terms' ? <TermsPage />
          : legalPage === 'dpa' ? <DataProcessingAgreementPage />
          : (
            <ToastProvider>
              <App />
            </ToastProvider>
          )}
      </LoadBoundary>
    </LanguageProvider>
  </StrictMode>,
)
