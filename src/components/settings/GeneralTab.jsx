import React from 'react';
import { Bold, CheckCircle2, DollarSign, Home, Italic, Landmark, Plus, Strikethrough, Wallet } from 'lucide-react';
import CopyIdButton from '../ui/CopyIdButton.jsx';
import InitialValuesCard from './InitialValuesCard.jsx';
import { OVERDUE_NOTICE_DAY } from '../../../shared/config/notifications.js';
import OptionBoxGroup from '../ui/OptionBoxGroup.jsx';
import { PaymentChannel, TimeboardType, TimelineColor } from '../../enums/index.js';
import PlanUsageBanner from '../PlanUsageBanner.jsx';

// Look of each timeboard type in the type card
const TIMEBOARD_TYPE_TEMPLATES = {
  [TimeboardType.CONDOFLOW]: {
    icon: Home,
    color: TimelineColor.CONDOFLOW,
    titleKey: 'templateCondoflow',
    descKey: 'templateCondoflowDesc'
  },
  [TimeboardType.FINANCIAL]: {
    icon: DollarSign,
    color: TimelineColor.FINANCIAL,
    titleKey: 'templateFinancial',
    descKey: 'templateFinancialDesc'
  },
  [TimeboardType.EMPTY]: {
    icon: Plus,
    color: TimelineColor.EMPTY,
    titleKey: 'templateEmpty',
    descKey: 'templateEmptyDesc'
  }
};

/** General tab of the timeboard settings: name, description, print template and, for condominiums, start month, base fee and notices. */
export default function GeneralTab({
  MAX_PRINT_TEMPLATE_LENGTH,
  applyPrintTemplateFormatting,
  generalForm,
  generalSaveSuccess,
  handlePrintTemplateInput,
  handlePrintTemplatePaste,
  handleSaveGeneral,
  isCondominium,
  isSavingGeneral,
  noticeStats,
  onInitialValuesSaved,
  persons,
  plansPath,
  pockets,
  printTemplateCharCount,
  printTemplateEditorRef,
  setGeneralForm,
  showToast,
  t,
  timeboard,
  timelines
}) {
  return (
    <div style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '28px' }}>
      <div>
        <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '700', color: 'var(--text-main)' }}>
          {t('timeboardSettings.general.title')}
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          {t('timeboardSettings.general.subtitle')}
        </p>
      </div>

      {/* CondoFlow license: plan in force, usage and the way to upgrade */}
      {isCondominium && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <PlanUsageBanner timeboardId={timeboard.id} refreshKey={persons.length} />
          <a href={plansPath} style={{ alignSelf: 'flex-start', fontSize: '0.82rem', fontWeight: 700, color: TimelineColor.CONDOFLOW }}>{t('plans.upgrade')}</a>
        </div>
      )}

      <form onSubmit={handleSaveGeneral} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {/* Name */}
        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {t('timeboardSettings.general.nameLabel')}
            {timeboard.id && <CopyIdButton id={timeboard.id} />}
          </label>
          <input
            type="text"
            required
            value={generalForm.name}
            onChange={(e) => setGeneralForm({ ...generalForm, name: e.target.value })}
            placeholder={t('timeboardSettings.general.namePlaceholder')}
            className="form-control"
            style={{
              background: 'var(--bg-card-hover)',
              border: '1px solid var(--border-glass)',
              borderRadius: '10px',
              padding: '12px 16px',
              color: 'var(--text-main)',
              fontSize: '0.95rem'
            }}
          />
        </div>

        {/* Description / Condo Name */}
        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-main)' }}>
            {generalForm.type === TimeboardType.CONDOFLOW
              ? (t('timeboardSettings.general.condoNameLabel'))
              : (t('timeboardSettings.general.descriptionLabel'))}
          </label>
          <input
            type="text"
            value={generalForm.description}
            onChange={(e) => setGeneralForm({ ...generalForm, description: e.target.value })}
            placeholder={generalForm.type === TimeboardType.CONDOFLOW
              ? (t('timeboardSettings.general.condoNamePlaceholder'))
              : (t('timeboardSettings.general.descriptionPlaceholder'))}
            maxLength={generalForm.type === TimeboardType.CONDOFLOW ? 100 : undefined}
            className="form-control"
            style={{
              background: 'var(--bg-card-hover)',
              border: '1px solid var(--border-glass)',
              borderRadius: '10px',
              padding: '12px 16px',
              color: 'var(--text-main)',
              fontSize: '0.92rem',
              resize: 'vertical'
            }}
          />
          {generalForm.type === TimeboardType.CONDOFLOW && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'right' }}>
              {generalForm.description?.length || 0}/100
            </span>
          )}
        </div>

        {/* Condominiums: accounting start date (mandatory), base monthly fee and where fees are received */}
        {isCondominium && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-main)' }}>{t('condoSettings.startDateLabel')}</label>
                <input
                  type="month"
                  required
                  value={generalForm.startMonth}
                  onChange={(e) => setGeneralForm({ ...generalForm, startMonth: e.target.value })}
                  className="form-control"
                  style={{ background: 'var(--bg-card-hover)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '10px 14px', color: 'var(--text-main)', fontSize: '0.92rem' }}
                />
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('condoSettings.startDateHelp')}</span>
              </div>
              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-main)' }}>{t('condoSettings.baseFeeLabel')}</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={generalForm.baseFeeAmount}
                  onChange={(e) => setGeneralForm({ ...generalForm, baseFeeAmount: e.target.value })}
                  placeholder={t('condoSettings.baseFeePlaceholder')}
                  className="form-control"
                  style={{ background: 'var(--bg-card-hover)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '10px 14px', color: 'var(--text-main)', fontSize: '0.92rem' }}
                />
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('condoSettings.baseFeeHelp')}</span>
              </div>
            </div>
            <InitialValuesCard
              timeboardId={timeboard.id}
              timelines={timelines}
              pockets={pockets}
              startMonth={generalForm.startMonth}
              onSaved={onInitialValuesSaved}
              showToast={showToast}
            />
            <OptionBoxGroup
              label={t('condoSettings.feeChannelLabel')}
              options={[
                { id: PaymentChannel.CASH, label: t('condoSettings.feeChannel.cash'), icon: Wallet, color: TimelineColor.CONDOFLOW },
                { id: PaymentChannel.BANK, label: t('condoSettings.feeChannel.bank'), icon: Landmark, color: TimelineColor.INVESTMENT }
              ]}
              value={generalForm.feeChannel}
              onChange={(feeChannel) => setGeneralForm({ ...generalForm, feeChannel })}
              marginBottom="0"
            />

            {/* Owners' notices: receipt and monthly overdue fees (push with the app, e-mail otherwise) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--border-glass)', background: 'var(--bg-app)' }}>
              <strong style={{ fontSize: '0.85rem', color: 'var(--text-main)' }}>{t('condoSettings.noticesTitle')}</strong>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t('condoSettings.noticesHelp')}</span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: 'var(--text-main)', cursor: 'pointer' }}>
                <input type="checkbox" checked={generalForm.notifyReceipts} onChange={(e) => setGeneralForm({ ...generalForm, notifyReceipts: e.target.checked })} />
                {t('condoSettings.notifyReceipts')}
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: 'var(--text-main)', cursor: 'pointer' }}>
                <input type="checkbox" checked={generalForm.notifyOverdue} onChange={(e) => setGeneralForm({ ...generalForm, notifyOverdue: e.target.checked })} />
                {t('condoSettings.notifyOverdue', { day: OVERDUE_NOTICE_DAY })}
              </label>
              {noticeStats && <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('condoSettings.emailsThisMonth', { count: noticeStats.sentThisMonth })}</span>}
            </div>
          </>
        )}

        {/* Timeboard Type */}
        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-main)' }}>
            {t('timeboardSettings.general.typeLabel')}
          </label>

          {(() => {
            const tmpl = TIMEBOARD_TYPE_TEMPLATES[generalForm.type] || TIMEBOARD_TYPE_TEMPLATES[TimeboardType.FINANCIAL];
            const Icon = tmpl.icon;
            return (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  border: `2px solid ${tmpl.color}`,
                  background: `${tmpl.color}1f`,
                  color: 'var(--text-main)',
                  maxWidth: '320px',
                  boxSizing: 'border-box'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}>
                  <div style={{ background: tmpl.color, padding: '8px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={18} style={{ color: TimelineColor.WHITE }} />
                  </div>
                  <span style={{ fontWeight: '700', color: tmpl.color, fontSize: '0.88rem' }}>
                    {t(`timeboardModal.${tmpl.titleKey}`)}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.74rem', fontWeight: '400', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                  {t(`timeboardModal.${tmpl.descKey}`)}
                </p>
              </div>
            );
          })()}
        </div>

        {/* Print Template Rich Text Editor */}
        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-main)' }}>
            {t('timeboardSettings.general.printTemplateLabel')}
          </label>
          <div style={{ position: 'relative' }}>
            {/* Toolbar */}
            <div
              style={{
                display: 'flex',
                gap: '4px',
                background: 'var(--bg-app)',
                padding: '2px 4px',
                borderRadius: '6px',
                border: '1px solid var(--border-glass)',
                alignSelf: 'flex-end'
              }}
            >
              <button
                type="button"
                onClick={() => applyPrintTemplateFormatting('bold')}
                title={t('diaryModal.bold')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-main)',
                  padding: '4px 7px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <Bold size={13} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => applyPrintTemplateFormatting('italic')}
                title={t('diaryModal.italic')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-main)',
                  padding: '4px 7px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <Italic size={13} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => applyPrintTemplateFormatting('strikethrough')}
                title={t('diaryModal.strikethrough')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-main)',
                  padding: '4px 7px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <Strikethrough size={13} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => applyPrintTemplateFormatting('normal')}
                title={t('diaryModal.normal')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-dim)',
                  padding: '4px 6px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '0.7rem',
                  fontWeight: '700'
                }}
              >
                {t('diaryModal.normal')}
              </button>
            </div>

            {/* Editor */}
            <div style={{ position: 'relative', marginTop: '8px' }}>
              <div
                ref={printTemplateEditorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={handlePrintTemplateInput}
                onPaste={handlePrintTemplatePaste}
                style={{
                  minHeight: '100px',
                  maxHeight: '180px',
                  overflowY: 'auto',
                  background: 'var(--bg-card-hover)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  color: 'var(--text-main)',
                  fontSize: '0.88rem',
                  lineHeight: '1.6',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              {!printTemplateCharCount && (
                <div
                  onClick={() => printTemplateEditorRef.current?.focus()}
                  style={{
                    position: 'absolute',
                    top: '10px',
                    left: '14px',
                    color: 'var(--text-dim)',
                    fontSize: '0.86rem',
                    pointerEvents: 'none',
                    userSelect: 'none'
                  }}
                >
                  {t('timeboardSettings.general.printTemplatePlaceholder')}
                </div>
              )}
            </div>
          </div>

          {/* Character counter */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              fontSize: '0.72rem',
              fontWeight: '700',
              color: printTemplateCharCount > MAX_PRINT_TEMPLATE_LENGTH * 0.9 ? TimelineColor.WARNING : 'var(--text-dim)',
              marginTop: '2px'
            }}
          >
            <span>
              {t('timeboardSettings.general.printTemplateCount', { count: printTemplateCharCount, max: MAX_PRINT_TEMPLATE_LENGTH })}
            </span>
          </div>
        </div>

        {/* Submit Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
          <button
            type="submit"
            disabled={isSavingGeneral}
            style={{
              background: generalSaveSuccess
                ? `linear-gradient(135deg, ${TimelineColor.SUCCESS} 0%, ${TimelineColor.SUCCESS} 100%)`
                : `linear-gradient(135deg, ${TimelineColor.PRIMARY} 0%, ${TimelineColor.PRIMARY} 100%)`,
              color: 'var(--text-white)',
              border: 'none',
              borderRadius: '10px',
              padding: '12px 24px',
              fontSize: '0.92rem',
              fontWeight: '700',
              cursor: isSavingGeneral ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: `0 4px 14px ${TimelineColor.PRIMARY}59`,
              transition: 'all 0.2s ease'
            }}
          >
            {generalSaveSuccess ? <CheckCircle2 size={16} /> : null}
            <span>{generalSaveSuccess ? t('timeboardSettings.general.savedButton') : t('timeboardSettings.general.saveButton')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
