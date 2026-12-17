import React from 'react';
import { AlertTriangle, Calendar, Check, ChevronsDownUp, ChevronsUpDown, PanelTop, RefreshCw, Settings, Trash2 } from 'lucide-react';
import { DATA_EXPORT_ENABLED } from '../../../shared/config/featureFlags.js';
import DataExportCard from '../DataExportCard.jsx';
import { HeaderDefaultState, TimelineColor } from '../../enums/index.js';
import InitialValuesCard from './InitialValuesCard.jsx';
import MonthPickerPopover from '../ui/MonthPickerPopover.jsx';
import OptionBoxGroup from '../ui/OptionBoxGroup.jsx';
import { startMonthOf } from './timeboardStartMonth.js';

/** Settings tab of the timeboard: where the calculations start and how the timeline headers open, and deleting the timeboard. */
export default function CalculationTab({
  computeMode,
  currentMonthKey,
  customComputeMonth,
  customMonthPickerYear,
  dateLocale,
  handleDeleteTimeboard,
  handleSaveSettings,
  headerDefaultState,
  isCondominium,
  isCustomMonthPickerOpen,
  isSavingSettings,
  onInitialValuesSaved,
  pockets,
  setComputeMode,
  setCustomComputeMonth,
  setCustomMonthPickerYear,
  setHeaderDefaultState,
  setIsCustomMonthPickerOpen,
  settingsSaveSuccess,
  showToast,
  t,
  timeboard,
  timelines
}) {
  return (
    <form
      onSubmit={handleSaveSettings}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        maxWidth: '720px'
      }}
    >
      {/* Header da Aba */}
      <div>
        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-main)' }}>
          {t('timeboardSettings.settingsTab.title')}
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {t('timeboardSettings.settingsTab.subtitle')}
        </p>
      </div>

      {/* Data portability: download every record of the timeboard */}
      {DATA_EXPORT_ENABLED && <DataExportCard timeboardId={timeboard?.id} />}

      {/* Card de Configuração: Contar a partir de (Compute From) — condominiums set it in Geral (start date) */}
      {!isCondominium && (
      <div
        style={{
          background: 'var(--bg-app)',
          border: '1px solid var(--border-glass)',
          borderRadius: '12px',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: `${TimelineColor.PRIMARY}26`,
              border: `1px solid ${TimelineColor.PRIMARY}4c`,
              color: TimelineColor.PRIMARY,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Calendar size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: '800', color: 'var(--text-main)' }}>
              {t('timeboardSettings.settingsTab.computeFromCardTitle')}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.4 }}>
              {t('timeboardSettings.settingsTab.computeFromCardDesc')}
            </div>
          </div>
        </div>

        {/* Opções de Seleção */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', marginTop: '4px' }}>
          {/* Opção 1: Todo o Histórico */}
          <div
            onClick={() => setComputeMode('all')}
            style={{
              padding: '14px',
              borderRadius: '10px',
              border: computeMode === 'all'
                ? `2px solid ${TimelineColor.PRIMARY}`
                : '1px solid var(--border-glass)',
              background: computeMode === 'all'
                ? `${TimelineColor.PRIMARY}1f`
                : 'var(--bg-app)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: '800', color: computeMode === 'all' ? TimelineColor.PRIMARY : 'var(--text-main)' }}>
                {t('timeboardSettings.settingsTab.computeFromOptionAll')}
              </span>
              <div
                style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: computeMode === 'all' ? `4px solid ${TimelineColor.PRIMARY}` : '2px solid var(--text-dim)',
                  background: computeMode === 'all' ? 'var(--bg-card)' : 'transparent'
                }}
              />
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
              1900-01-01
            </span>
          </div>

          {/* Opção 2: Mês Atual */}
          <div
            onClick={() => setComputeMode('current')}
            style={{
              padding: '14px',
              borderRadius: '10px',
              border: computeMode === 'current'
                ? `2px solid ${TimelineColor.PRIMARY}`
                : '1px solid var(--border-glass)',
              background: computeMode === 'current'
                ? `${TimelineColor.PRIMARY}1f`
                : 'var(--bg-app)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: '800', color: computeMode === 'current' ? TimelineColor.PRIMARY : 'var(--text-main)' }}>
                {t('timeboardSettings.settingsTab.computeFromOptionCurrent', { month: currentMonthKey })}
              </span>
              <div
                style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: computeMode === 'current' ? `4px solid ${TimelineColor.PRIMARY}` : '2px solid var(--text-dim)',
                  background: computeMode === 'current' ? 'var(--bg-card)' : 'transparent'
                }}
              />
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
              {currentMonthKey}-01
            </span>
          </div>

          {/* Opção 3: Mês Personalizado */}
          <div
            onClick={() => setComputeMode('custom')}
            style={{
              padding: '14px',
              borderRadius: '10px',
              border: computeMode === 'custom'
                ? `2px solid ${TimelineColor.PRIMARY}`
                : '1px solid var(--border-glass)',
              background: computeMode === 'custom'
                ? `${TimelineColor.PRIMARY}1f`
                : 'var(--bg-app)',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: '800', color: computeMode === 'custom' ? TimelineColor.PRIMARY : 'var(--text-main)' }}>
                {t('timeboardSettings.settingsTab.computeFromOptionCustom')}
              </span>
              <div
                style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: computeMode === 'custom' ? `4px solid ${TimelineColor.PRIMARY}` : '2px solid var(--text-dim)',
                  background: computeMode === 'custom' ? 'var(--bg-card)' : 'transparent'
                }}
              />
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
              {customComputeMonth || currentMonthKey}
            </span>
          </div>
        </div>

        {/* Seletor do Mês Personalizado com MonthPickerPopover estilizado */}
        {computeMode === 'custom' && (
          <div style={{ marginTop: '6px' }}>
            <MonthPickerPopover
              value={customComputeMonth}
              onChange={(month) => {
                setCustomComputeMonth(month);
                const [y] = month.split('-').map(Number);
                if (!isNaN(y)) setCustomMonthPickerYear(y);
              }}
              accent={TimelineColor.PRIMARY}
              dateLocale={dateLocale}
              label={t('timeboardSettings.settingsTab.computeFromMonthLabel')}
              isOpen={isCustomMonthPickerOpen}
              onToggle={() => setIsCustomMonthPickerOpen(!isCustomMonthPickerOpen)}
              year={customMonthPickerYear}
              onYearChange={setCustomMonthPickerYear}
              allowPast={true}
            />
          </div>
        )}
      </div>
      )}

      {!isCondominium && (
        <InitialValuesCard
          timeboardId={timeboard.id}
          timelines={timelines}
          pockets={pockets}
          startMonth={startMonthOf(timeboard)}
          onSaved={onInitialValuesSaved}
          showToast={showToast}
        />
      )}

      {/* Card de Configuração: headers colapsados / expandidos por defeito */}
      <div
        style={{
          background: 'var(--bg-app)',
          border: '1px solid var(--border-glass)',
          borderRadius: '12px',
          padding: '20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'var(--primary-glow)',
              border: '1px solid var(--border-glass-glow)',
              color: TimelineColor.PRIMARY,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <PanelTop size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: '800', color: 'var(--text-main)' }}>
              {t('timeboardSettings.settingsTab.headerDefaultStateTitle')}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.4 }}>
              {t('timeboardSettings.settingsTab.headerDefaultStateDesc')}
            </div>
          </div>
        </div>
        <OptionBoxGroup
          options={[
            { id: HeaderDefaultState.COLLAPSED, label: t('timeboardSettings.settingsTab.headerCollapsed'), icon: ChevronsDownUp, color: TimelineColor.PRIMARY },
            { id: HeaderDefaultState.EXPANDED, label: t('timeboardSettings.settingsTab.headerExpanded'), icon: ChevronsUpDown, color: TimelineColor.PRIMARY }
          ]}
          value={headerDefaultState}
          onChange={setHeaderDefaultState}
          marginBottom="0"
        />
      </div>

      {/* Botão Salvar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '10px' }}>
        <button
          type="submit"
          disabled={isSavingSettings}
          className="btn btn-primary"
          style={{
            padding: '10px 24px',
            borderRadius: '8px',
            fontSize: '0.84rem',
            fontWeight: '800',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            cursor: isSavingSettings ? 'not-allowed' : 'pointer'
          }}
        >
          {isSavingSettings ? (
            <>
              <RefreshCw size={15} className="spin-animation" />
              <span>{t('timeboardSettings.settingsTab.savingButton')}</span>
            </>
          ) : settingsSaveSuccess ? (
            <>
              <Check size={15} />
              <span>{t('timeboardSettings.settingsTab.computeFromSavedToast')}</span>
            </>
          ) : (
            <>
              <Settings size={15} />
              <span>{t('timeboardSettings.settingsTab.saveButton')}</span>
            </>
          )}
        </button>
      </div>

      {/* Danger Zone - Delete Timeboard */}
      <div
        style={{
          marginTop: '24px',
          padding: '20px 24px',
          background: `${TimelineColor.DANGER}0a`,
          border: `1px solid ${TimelineColor.DANGER}33`,
          borderRadius: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
          <AlertTriangle size={22} style={{ color: TimelineColor.DANGER, flexShrink: 0, marginTop: '2px' }} />
          <div>
            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '700', color: TimelineColor.DANGER }}>
              {t('timeboardSettings.general.deleteTimeboardTitle')}
            </h4>
            <p style={{ margin: '3px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {t('timeboardSettings.general.deleteTimeboardDesc')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDeleteTimeboard}
          style={{
            background: `${TimelineColor.DANGER}26`,
            border: `1px solid ${TimelineColor.DANGER}4c`,
            color: TimelineColor.DANGER,
            padding: '10px 18px',
            borderRadius: '8px',
            fontWeight: '700',
            fontSize: '0.86rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            transition: 'all 0.2s ease'
          }}
        >
          <Trash2 size={16} />
          <span>{t('timeboardSettings.general.deleteButton')}</span>
        </button>
      </div>

    </form>
  );
}
