import React, { useState, useEffect, useRef } from 'react';
import UnitImportPanel from './UnitImportPanel.jsx';
import PeopleTab from './settings/PeopleTab.jsx';
import { UNIT_IMPORT_ENABLED } from '../../shared/config/featureFlags.js';
import { usePermissions } from '../context/PermissionsContext.jsx';
import AuditHistoryTab from './settings/AuditHistoryTab.jsx';
import {
  X,
  Settings,
  Sliders,
  Users,
  FileText,
  CheckCircle2,
  UserCheck,
  Home,
  History,
  FileUp
} from 'lucide-react';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { PaymentChannel, PersonCategory, TimeboardType, HeaderDefaultState, TimelineColor, TimeboardSettingsTab, personCategoryOf } from '../enums/index.js';
import { buildPath, ProductPage } from '../app/routes.js';
import { productOfTimeboardType } from '../../shared/config/products.js';

import * as api from '../services/api.js';
import TimeboardReportsTab from './reports/TimeboardReportsTab.jsx';
import GeneralTab from './settings/GeneralTab.jsx';
import { startMonthOf } from './settings/timeboardStartMonth.js';
import CalculationTab from './settings/CalculationTab.jsx';
import { htmlToMarkdown, markdownToHtml } from './settings/printTemplateMarkdown.js';


export default function TimeboardSettingsModal({
  isOpen,
  onClose,
  timeboard,
  onSaveTimeboard,
  onDeleteTimeboard,
  onEntitySaved,
  onInitialValuesSaved,
  timelines = [],
  events = [],
  pockets = [],
  initialTab = TimeboardSettingsTab.GENERAL
}) {
  const { t, dateLocale } = useTranslation();
  const currentMonthKey = new Date().toISOString().substring(0, 7);

  // Print template rich text editor formatting
  const applyPrintTemplateFormatting = (formatType) => {
    if (!printTemplateEditorRef.current) return;
    printTemplateEditorRef.current.focus();

    switch (formatType) {
      case 'bold':
        document.execCommand('bold', false, null);
        break;
      case 'italic':
        document.execCommand('italic', false, null);
        break;
      case 'strikethrough':
        document.execCommand('strikeThrough', false, null);
        break;
      case 'normal':
        document.execCommand('removeFormat', false, null);
        break;
      default:
        break;
    }

    handlePrintTemplateInput();
  };

  const handlePrintTemplateInput = () => {
    if (!printTemplateEditorRef.current) return;
    const plainText = printTemplateEditorRef.current.innerText || '';
    const currentLen = plainText.length;
    setPrintTemplateCharCount(currentLen);

    const md = htmlToMarkdown(printTemplateEditorRef.current.innerHTML);
    setGeneralForm((prev) => ({ ...prev, print_template: md }));
  };

  const handlePrintTemplatePaste = (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
    handlePrintTemplateInput();
  };

  // Active tab (contributors only see the reports; admins also see the change history)
  const { canManage } = usePermissions();
  const [userSelectedTab, setUserSelectedTab] = useState(null);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setUserSelectedTab(null);
    }
  }

  const currentTab = userSelectedTab ?? initialTab ?? TimeboardSettingsTab.GENERAL;
  const activeTab = canManage ? currentTab : TimeboardSettingsTab.REPORTS;
  const setActiveTab = setUserSelectedTab;

  // General tab form state
  const [generalForm, setGeneralForm] = useState({
    name: '',
    description: '',
    type: TimeboardType.FINANCIAL,
    print_template: '',
    // Condominiums: accounting start month (yyyy-MM), base monthly fee and where fees are received
    startMonth: '',
    baseFeeAmount: '',
    feeChannel: PaymentChannel.CASH,
    // Condominiums: owners' notices (receipt, monthly overdue fees)
    notifyReceipts: false,
    notifyOverdue: false
  });
  const [noticeStats, setNoticeStats] = useState(null);
  const [isSavingGeneral, setIsSavingGeneral] = useState(false);
  const [generalSaveSuccess, setGeneralSaveSuccess] = useState(false);

  // Print template rich text editor state
  const printTemplateEditorRef = useRef(null);
  const [printTemplateCharCount, setPrintTemplateCharCount] = useState(0);
  const MAX_PRINT_TEMPLATE_LENGTH = 500;

  // Settings tab form state (Compute From)
  const [computeMode, setComputeMode] = useState('all'); // 'all' | 'current' | 'custom'
  const [headerDefaultState, setHeaderDefaultState] = useState(HeaderDefaultState.COLLAPSED);
  const [customComputeMonth, setCustomComputeMonth] = useState(currentMonthKey);
  const [isCustomMonthPickerOpen, setIsCustomMonthPickerOpen] = useState(false);
  const [customMonthPickerYear, setCustomMonthPickerYear] = useState(() => new Date().getFullYear());
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsSaveSuccess, setSettingsSaveSuccess] = useState(false);

  // People of the timeboard (entities / units / members tabs) and its invitations
  const [persons, setPersons] = useState([]);
  // Condominiums: panel that imports units from a spreadsheet
  const [isUnitImportOpen, setIsUnitImportOpen] = useState(false);
  const [invitations, setInvitations] = useState([]);
  const [isLoadingPersons, setIsLoadingPersons] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Sync state when timeboard or isOpen changes
  useEffect(() => {
    if (isOpen && timeboard) {
      const printTemplateMd = timeboard.printTemplate ?? timeboard.print_template ?? '';
      setGeneralForm({
        name: timeboard.name || '',
        description: timeboard.description || '',
        type: timeboard.type || TimeboardType.FINANCIAL,
        print_template: printTemplateMd,
        startMonth: startMonthOf(timeboard),
        baseFeeAmount: timeboard.baseFeeAmount ?? '',
        feeChannel: timeboard.feeChannel || PaymentChannel.CASH,
        notifyReceipts: Boolean(timeboard.notifyReceipts),
        notifyOverdue: Boolean(timeboard.notifyOverdue)
      });
      if (timeboard.type === TimeboardType.CONDOFLOW) api.fetchCondoNoticeStats(timeboard.id).then(setNoticeStats).catch(() => setNoticeStats(null));

      setHeaderDefaultState(timeboard.headerDefaultState === HeaderDefaultState.EXPANDED ? HeaderDefaultState.EXPANDED : HeaderDefaultState.COLLAPSED);

      const rawCompute = timeboard.computeFrom || timeboard.compute_from;
      if (!rawCompute || rawCompute === '1900-01-01' || rawCompute === '1900-01') {
        setComputeMode('all');
        setCustomComputeMonth(currentMonthKey);
        setCustomMonthPickerYear(new Date().getFullYear());
      } else {
        const monthKey = String(rawCompute).substring(0, 7);
        const [y] = monthKey.split('-').map(Number);
        if (!isNaN(y)) setCustomMonthPickerYear(y);
        if (monthKey === currentMonthKey) {
          setComputeMode('current');
          setCustomComputeMonth(currentMonthKey);
        } else {
          setComputeMode('custom');
          setCustomComputeMonth(monthKey);
        }
      }

      loadPersons(timeboard.id);
    }
  }, [isOpen, timeboard?.id, activeTab, timeboard?.printTemplate, timeboard?.print_template]);

  // Initialize print template editor when ref is available and tab is general
  useEffect(() => {
    if (isOpen && activeTab === TimeboardSettingsTab.GENERAL && printTemplateEditorRef.current) {
      const printTemplateMd = generalForm.print_template || timeboard?.printTemplate || timeboard?.print_template || '';
      printTemplateEditorRef.current.innerHTML = markdownToHtml(printTemplateMd);
      const plainText = printTemplateEditorRef.current.innerText || '';
      setPrintTemplateCharCount(plainText.length);
    }
  }, [isOpen, activeTab, timeboard?.id, timeboard?.printTemplate, timeboard?.print_template]);

  const loadPersons = async (timeboardId) => {
    if (!timeboardId) return;
    setIsLoadingPersons(true);
    try {
      const [personsData, invitesData] = await Promise.all([
        api.fetchPersons(timeboardId),
        api.fetchTimeboardInvitations(timeboardId).catch(() => [])
      ]);
      setPersons(Array.isArray(personsData) ? personsData : []);
      setInvitations(Array.isArray(invitesData) ? invitesData : []);
    } catch (err) {
      console.error('Failed to load persons & invitations:', err);
      setPersons([]);
      setInvitations([]);
    } finally {
      setIsLoadingPersons(false);
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Esc closes the innermost open layer first (invitation, entity form, month picker), then the settings modal
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (isCustomMonthPickerOpen) {
        setIsCustomMonthPickerOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCustomMonthPickerOpen, onClose]);

  if (!isOpen || !timeboard) return null;

  // Handler: Save General Info
  const handleSaveGeneral = async (e) => {
    e.preventDefault();
    if (!generalForm.name.trim()) return;
    setIsSavingGeneral(true);
    try {
      const printVal = generalForm.print_template?.trim() || '';
      await onSaveTimeboard({
        ...timeboard,
        name: generalForm.name.trim(),
        description: generalForm.description.trim(),
        print_template: printVal,
        printTemplate: printVal,
        // Condominiums: accounting start date (mandatory), base fee and fee channel
        ...(timeboard.type === TimeboardType.CONDOFLOW ? {
          computeFrom: generalForm.startMonth ? `${generalForm.startMonth}-01` : (timeboard.computeFrom || null),
          compute_from: generalForm.startMonth ? `${generalForm.startMonth}-01` : (timeboard.compute_from || null),
          baseFeeAmount: generalForm.baseFeeAmount === '' ? null : Number(String(generalForm.baseFeeAmount).replace(',', '.')),
          feeChannel: generalForm.feeChannel,
          notifyReceipts: generalForm.notifyReceipts,
          notifyOverdue: generalForm.notifyOverdue
        } : {})
      });
      setGeneralSaveSuccess(true);
      setTimeout(() => setGeneralSaveSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save timeboard:', err);
    } finally {
      setIsSavingGeneral(false);
    }
  };

  // Handler: Save Settings Tab (Compute From)
  const handleSaveSettings = async (e) => {
    e?.preventDefault?.();
    setIsSavingSettings(true);

    let finalComputeFrom = '1900-01-01';
    if (computeMode === 'current') {
      finalComputeFrom = `${currentMonthKey}-01`;
    } else if (computeMode === 'custom') {
      finalComputeFrom = customComputeMonth ? `${customComputeMonth}-01` : '1900-01-01';
    }

    try {
      await onSaveTimeboard({
        ...timeboard,
        ...(timeboard.type === TimeboardType.CONDOFLOW ? {} : { computeFrom: finalComputeFrom, compute_from: finalComputeFrom }),
        headerDefaultState
      });
      setSettingsSaveSuccess(true);
      showToast(t('timeboardSettings.settingsTab.computeFromSavedToast'));
      setTimeout(() => setSettingsSaveSuccess(false), 2500);
    } catch (err) {
      console.error('Failed to save timeboard settings:', err);
      showToast(err.message || t('timeboardSettings.settingsTab.saveFailedToast'));
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Handler: Delete Timeboard
  const handleDeleteTimeboard = () => {
    if (onDeleteTimeboard) {
      onDeleteTimeboard(timeboard.id);
      onClose();
    }
  };

  // Condominiums split people into units, entities and members (each in its own tab)
  const isCondominium = timeboard.type === TimeboardType.CONDOFLOW;
  const currentUser = api.getCurrentUser();
  const peopleCount = (category) => persons.filter((p) => personCategoryOf(p) === category).length;
  // Plans page of the timeboard's product (/condoflow/planos)
  const plansPath = buildPath({ product: productOfTimeboardType(timeboard.type), page: ProductPage.PLANS });
  const peopleTabProps = { timeboard, persons, setPersons, invitations, isLoading: isLoadingPersons, onReload: () => loadPersons(timeboard.id), onEntitySaved, showToast };

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'var(--overlay-backdrop)',
        backdropFilter: 'blur(12px)',
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        animation: 'tbFadeIn 0.2s ease-out'
      }}
    >
      <style>{`
        @keyframes tbFadeIn {
          from { opacity: 0; transform: scale(0.98); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes tbPulseGlow {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.45; transform: scale(0.9); }
        }
        @keyframes tbSlideDown {
          from { opacity: 0; transform: translateY(-10px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .tb-settings-window {
          width: 95vw;
          max-width: 1240px;
          height: 88vh;
          max-height: 860px;
          display: flex;
          flex-direction: column;
          background: var(--bg-card);
          border: 1px solid var(--border-glass);
          border-radius: 20px;
          box-shadow: var(--shadow-sm);
          overflow: hidden;
          position: relative;
        }

        .tb-modal-body-layout {
          display: flex;
          flex: 1;
          min-height: 0;
          overflow: hidden;
        }

        .tb-sidebar-nav {
          width: 240px;
          flex-shrink: 0;
          border-right: 1px solid var(--border-glass);
          padding: 20px 14px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          background: var(--bg-app);
        }

        .tb-main-content {
          flex: 1;
          min-width: 0;
          padding: 28px 32px;
          overflow-y: auto;
          background: transparent;
        }

        .tb-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
        }

        .tb-desktop-table-view {
          display: block;
        }

        .tb-mobile-cards-view {
          display: none;
        }

        .tb-table-row:hover {
          background: var(--bg-card-hover) !important;
        }

        @media (max-width: 960px) {
          .tb-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 768px) {
          .tb-settings-window {
            width: 100vw;
            height: 100vh;
            max-height: 100vh;
            border-radius: 0;
            border: none;
          }
          .tb-modal-body-layout {
            flex-direction: column;
          }
          .tb-sidebar-nav {
            width: 100%;
            flex-direction: row;
            overflow-x: auto;
            padding: 10px 14px;
            border-right: none;
            border-bottom: 1px solid var(--border-glass);
            gap: 8px;
          }
          .tb-sidebar-nav button {
            white-space: nowrap;
          }
          .tb-main-content {
            padding: 16px 14px;
          }
          .tb-kpi-grid {
            grid-template-columns: 1fr 1fr;
            gap: 8px;
          }
          .tb-desktop-table-view {
            display: none;
          }
          .tb-mobile-cards-view {
            display: flex;
            flex-direction: column;
            gap: 12px;
          }
        }
      `}</style>

      {/* Full-Window Settings Container */}
      <div className="modal-container tb-settings-window">
        {/* Toast Notification */}
        {toastMessage && (
          <div
            style={{
              position: 'absolute',
              top: '16px',
              right: '24px',
              zIndex: 1300,
              background: `linear-gradient(135deg, ${TimelineColor.SUCCESS} 0%, ${TimelineColor.SUCCESS} 100%)`,
              color: 'var(--text-white)',
              padding: '10px 18px',
              borderRadius: '10px',
              boxShadow: `0 10px 25px ${TimelineColor.SUCCESS}66`,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.88rem',
              fontWeight: '600',
              animation: 'tbSlideDown 0.3s ease-out'
            }}
          >
            <CheckCircle2 size={18} />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Top Header Bar */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-glass)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-card)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: `linear-gradient(135deg, ${TimelineColor.PRIMARY} 0%, ${TimelineColor.VIOLET} 100%)`,
                color: 'var(--text-white)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: `0 4px 14px ${TimelineColor.PRIMARY}59`,
                flexShrink: 0
              }}
            >
              <Settings size={22} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-main)' }}>
                {t('timeboardSettings.modalTitle')}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {t('timeboardSettings.modalSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            style={{
              background: 'transparent',
              border: '1px solid var(--border-glass)',
              color: 'var(--text-muted)',
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              flexShrink: 0
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = `${TimelineColor.DANGER}26`;
              e.currentTarget.style.color = TimelineColor.DANGER;
              e.currentTarget.style.borderColor = `${TimelineColor.DANGER}4c`;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = 'var(--text-muted)';
              e.currentTarget.style.borderColor = 'var(--border-glass)';
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body with Sidebar Tabs + Content Area */}
        <div className="tb-modal-body-layout">
          {/* Tabs Sidebar */}
          <div className="tb-sidebar-nav">
            {canManage && (
            <TabButton
              active={activeTab === TimeboardSettingsTab.GENERAL}
              onClick={() => setActiveTab(TimeboardSettingsTab.GENERAL)}
              icon={<Sliders size={18} />}
              label={t('timeboardSettings.tabs.general')}
            />
            )}
            {canManage && isCondominium && (
            <TabButton
              active={activeTab === TimeboardSettingsTab.UNITS}
              onClick={() => setActiveTab(TimeboardSettingsTab.UNITS)}
              icon={<Home size={18} />}
              label={t('people.tabs.units')}
              badge={peopleCount(PersonCategory.UNIT) || null}
            />
            )}
            {canManage && (
            <TabButton
              active={activeTab === TimeboardSettingsTab.ENTITIES}
              onClick={() => setActiveTab(TimeboardSettingsTab.ENTITIES)}
              icon={<Users size={18} />}
              label={isCondominium ? t('people.tabs.entities') : t('timeboardSettings.tabs.entities')}
              badge={(isCondominium ? peopleCount(PersonCategory.ENTITY) : persons.length) || null}
            />
            )}
            {canManage && isCondominium && (
            <TabButton
              active={activeTab === TimeboardSettingsTab.MEMBERS}
              onClick={() => setActiveTab(TimeboardSettingsTab.MEMBERS)}
              icon={<UserCheck size={18} />}
              label={t('people.tabs.members')}
              badge={peopleCount(PersonCategory.MEMBER) || null}
            />
            )}
            <TabButton
              active={activeTab === TimeboardSettingsTab.REPORTS}
              onClick={() => setActiveTab(TimeboardSettingsTab.REPORTS)}
              icon={<FileText size={18} />}
              label={t('timeboardSettings.tabs.reports')}
            />
            {canManage && (
            <TabButton
              active={activeTab === TimeboardSettingsTab.HISTORY}
              onClick={() => setActiveTab(TimeboardSettingsTab.HISTORY)}
              icon={<History size={18} />}
              label={t('auditLog.tab')}
            />
            )}
            {canManage && (
            <TabButton
              active={activeTab === TimeboardSettingsTab.SETTINGS}
              onClick={() => setActiveTab(TimeboardSettingsTab.SETTINGS)}
              icon={<Settings size={18} />}
              label={t('timeboardSettings.tabs.settings')}
            />
            )}
          </div>

          {/* Tab Content Area */}
          <div className="tb-main-content">
            {/* TAB 1: GERAL */}
            {activeTab === TimeboardSettingsTab.GENERAL && (
              <GeneralTab
                MAX_PRINT_TEMPLATE_LENGTH={MAX_PRINT_TEMPLATE_LENGTH}
                applyPrintTemplateFormatting={applyPrintTemplateFormatting}
                generalForm={generalForm}
                generalSaveSuccess={generalSaveSuccess}
                handlePrintTemplateInput={handlePrintTemplateInput}
                handlePrintTemplatePaste={handlePrintTemplatePaste}
                handleSaveGeneral={handleSaveGeneral}
                isCondominium={isCondominium}
                isSavingGeneral={isSavingGeneral}
                noticeStats={noticeStats}
                onInitialValuesSaved={onInitialValuesSaved}
                persons={persons}
                plansPath={plansPath}
                pockets={pockets}
                printTemplateCharCount={printTemplateCharCount}
                printTemplateEditorRef={printTemplateEditorRef}
                setGeneralForm={setGeneralForm}
                showToast={showToast}
                t={t}
                timeboard={timeboard}
                timelines={timelines}
              />
            
            )}

            {/* People: condominiums have units, entities and members; other timeboards one list */}
            {activeTab === TimeboardSettingsTab.UNITS && isCondominium && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {UNIT_IMPORT_ENABLED && (isUnitImportOpen ? (
                  <UnitImportPanel timeboardId={timeboard.id} onImported={() => loadPersons(timeboard.id)} onClose={() => setIsUnitImportOpen(false)} />
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsUnitImportOpen(true)}
                    style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'transparent', color: 'var(--text-main)', fontSize: '0.82rem', cursor: 'pointer' }}
                  >
                    <FileUp size={15} />{t('unitImport.open')}
                  </button>
                ))}
                <PeopleTab {...peopleTabProps} category={PersonCategory.UNIT} />
              </div>
            )}
            {activeTab === TimeboardSettingsTab.ENTITIES && (
              <PeopleTab {...peopleTabProps} category={isCondominium ? PersonCategory.ENTITY : undefined} />
            )}
            {activeTab === TimeboardSettingsTab.MEMBERS && isCondominium && (
              <PeopleTab {...peopleTabProps} category={PersonCategory.MEMBER} />
            )}

            {/* TAB: RELATÓRIOS / REPORTS */}
            {activeTab === TimeboardSettingsTab.REPORTS && (
              <div style={{ maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '28px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '700', color: 'var(--text-main)' }}>
                    {t('timeboardSettings.reports.title')}
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    {t('timeboardSettings.reports.subtitle')}
                  </p>
                </div>
                <TimeboardReportsTab
                  timeboard={timeboard}
                  timelines={timelines}
                  events={events}
                  pockets={pockets}
                  persons={persons}
                  currentUser={currentUser}
                />
              </div>
            )}

            {/* TAB: HISTÓRICO DE ALTERAÇÕES (admins) */}
            {activeTab === TimeboardSettingsTab.HISTORY && <AuditHistoryTab timeboardId={timeboard?.id} />}

            {/* TAB: CONFIGURAÇÕES DO TIMEBOARD (COMPUTE FROM) */}
            {activeTab === TimeboardSettingsTab.SETTINGS && (
              <CalculationTab
                computeMode={computeMode}
                currentMonthKey={currentMonthKey}
                customComputeMonth={customComputeMonth}
                customMonthPickerYear={customMonthPickerYear}
                dateLocale={dateLocale}
                handleDeleteTimeboard={handleDeleteTimeboard}
                handleSaveSettings={handleSaveSettings}
                headerDefaultState={headerDefaultState}
                isCondominium={isCondominium}
                isCustomMonthPickerOpen={isCustomMonthPickerOpen}
                isSavingSettings={isSavingSettings}
                onInitialValuesSaved={onInitialValuesSaved}
                pockets={pockets}
                setComputeMode={setComputeMode}
                setCustomComputeMonth={setCustomComputeMonth}
                setCustomMonthPickerYear={setCustomMonthPickerYear}
                setHeaderDefaultState={setHeaderDefaultState}
                setIsCustomMonthPickerOpen={setIsCustomMonthPickerOpen}
                settingsSaveSuccess={settingsSaveSuccess}
                showToast={showToast}
                t={t}
                timeboard={timeboard}
                timelines={timelines}
              />
            
            )}
          </div>
        </div>
      </div>

    </div>
  );
}

function TabButton({ active, onClick, icon, label, badge }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '11px 14px',
        borderRadius: '10px',
        border: 'none',
        background: active ? `${TimelineColor.PRIMARY}26` : 'transparent',
        color: active ? 'var(--primary-light)' : 'var(--text-muted)',
        fontSize: '0.88rem',
        fontWeight: active ? '700' : '500',
        cursor: 'pointer',
        transition: 'all 0.15s ease',
        textAlign: 'left',
        width: '100%'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        {icon}
        <span>{label}</span>
      </div>
      {badge !== null && badge !== undefined && (
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: '700',
            background: active ? 'var(--primary)' : 'var(--bg-app)',
            color: 'var(--text-white)',
            padding: '1px 7px',
            borderRadius: '999px'
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
}
