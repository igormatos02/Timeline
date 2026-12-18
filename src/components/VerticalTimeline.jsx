import React, { useState, useMemo, useCallback, useDeferredValue } from 'react';
import { EXPENSE_CATEGORY_ITEMS, CONDO_EXPENSE_CATEGORY_ITEMS, CONDO_EXPENSE_CATEGORY_IDS, balanceKnownCategories, flowIncomeCategoryMeta } from './timeline/timelineFilterItems.js';
import { CONDO_EXPENSE_CATEGORY_META, CONDO_INCOME_CATEGORY_META, EXPENSE_CATEGORY_META, INCOME_CATEGORY_META } from './event-modals/FinancialEventModalConfig.js';
import { presentBalanceCategories } from '../utils/balanceCategories.js';
import { openObligationsTotal } from '../utils/personObligations.js';
import { groupEventsByDate } from '../utils/eventSorting.js';
import {
  format,
  parseISO,
  eachDayOfInterval,
  eachMonthOfInterval,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth
} from 'date-fns';
import { pt, enUS } from 'date-fns/locale';
import {
  Plus,
  Calendar,
  Layers,
  Clock,
  Sparkles,
  Tag,
  Pin,
  Repeat,
  DollarSign,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  Landmark,
  CheckCircle2,
  Play,
  Home,
  CreditCard,
  FileText,
  Zap,
  Utensils,
  ShieldCheck,
  User,
  Building2,
  UserCheck,
  Loader2
} from 'lucide-react';
import { createEventDayComparator, buildPersonsById } from '../utils/eventSorting.js';
import { useTimeboard } from '../context/TimeboardContext.jsx';
import FloatingTaskStack from './FloatingTaskStack';
import { getPaletteTheme } from '../../shared/config/colorPalettes.js';
import {
  EventType,
  EventStatus,
  ReceiptPart,
  TimelineType,
  isWalletTimelineType,
  TimelineStatus,
  TimeboardType,
  TimelineColor,
  getDefaultTimelineColor,
  IncomeEventCategory,
  ExpensesEventCategory,
  LoanEventCategory,
  AmortizationEventCategory,
  AmortizationStrategy,
  PersonType,
  normalizeTimelineType,
  isLoanTimelineType,
  BalanceViewMode,
  MonthProjectionMode,
  MovementKind,
  entityDirectionToBalanceMode
} from '../enums/index.js';
import { getTimelineDropdownOptions } from '../utils/timelineConfig.jsx';

// Future months shown per click on "load future months"
const FUTURE_MONTHS_STEP = 12;
// Time given to the newly loaded months to reach their real height
const LOAD_MORE_SETTLE_MS = 1000;
// Shared empty list: a new [] each render would invalidate the memoized lists built from the events
const EMPTY_EVENTS = [];
import FilterSwitch from './sidebar/FilterSwitch.jsx';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { GENERAL_SPACE_KEY } from '../../shared/finance/savingsSpaces.js';



import ReceiptModal from './modals/ReceiptModal.jsx';
import MonthClosingModal from './reports/MonthClosingModal.jsx';
import HistoryPrintModal from './modals/HistoryPrintModal.jsx';
import { EventActionsProvider } from '../context/EventActionsContext.jsx';
import { usePermissions } from '../context/PermissionsContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import TimelineSidebar from './timeline/TimelineSidebar.jsx';
import TimelineMonthView from './timeline/TimelineMonthView.jsx';
import TimelineYearView from './timeline/TimelineYearView.jsx';
import TimelineDayView from './timeline/TimelineDayView.jsx';
import TimelineWeekView from './timeline/TimelineWeekView.jsx';
import { useShownFutureMonths } from './timeline/useShownFutureMonths.js';
import { periodYearsOf } from './timeline/periodYears.js';
import TimelineFilteredListView from './timeline/TimelineFilteredListView.jsx';
import { useTimelineReceipts } from './timeline/useTimelineReceipts.js';
import { useTimelineMonthlyFlows } from './timeline/useTimelineMonthlyFlows.js';
import { useTimelineFilteredEvents } from './timeline/useTimelineFilteredEvents.js';
import { collectTimelineEntities, eventBelongsToTimeline, eventMatchesEntity, isFloatingTask } from './timeline/timelineEventRules.js';
import { useTimelinePosition } from './timeline/useTimelinePosition.js';
import { useTimelineEntityView } from './timeline/useTimelineEntityView.js';
import { periodLoadMore } from './timeline/periodLoadMore.js';


function VerticalTimeline({
  timeboards = [],
  activeTimeboardId = null,
  onSelectTimeboard,
  onOpenEditTimeboard,
  onOpenCreateTimeboard,
  onNavigateToHub,
  lockedEntityId = null,
  timeline,
  timelines = [],
  activeTimeboard = null,
  currentUser = null,
  activeFinancialTab = '',
  pockets = [],
  persons = [],
  onOpenCreatePocket: onOpenCreatePocketProp,
  onEditPocket: onEditPocketProp,
  onDeletePocket: onDeletePocketProp,
  onSelectFinancialTab,
  onEditEvent,
  onUpdateEventDirect,
  onDeleteEvent,
  onToggleTask,
  onAddEventForDate: onAddEventForDateProp,
  onCompleteFloatingTask: onCompleteFloatingTaskProp,
  onAddFloatingTask: onAddFloatingTaskProp,
  onUpdateFloatingTaskPriority: onUpdateFloatingTaskPriorityProp,
  onAddChecklistItem,
  onDeleteChecklistItem,
  onToggleLoanPayment,
  onPayUpToHere,
  onOpenEditInstallment,
  onOpenAmortizationModal: onOpenAmortizationModalProp,
  onOpenWithdrawModal: onOpenWithdrawModalProp,
  onNavigateToTimeline,
  onCorrectEvent,
  onDuplicateEvent,
  onReactivateEvent,
  onPatchEventLocal,
  onCreateTimeline: onCreateTimelineProp,
  headerComponent,
  futureHorizonYears = 1,
  pastHorizonYears = 1,
  onLoadMoreFuture,
  onLoadMorePast
}) {
  const { language, t } = useTranslation();
  const { showToast } = useToast();
  const { isCondoflow } = useTimeboard();
  // Events of a same day: condoflow timeboards are ordered by the obligator identifier (unit), others by title
  const personsById = useMemo(() => buildPersonsById(persons), [persons]);
  const dayComparator = useMemo(
    () => createEventDayComparator({ personsById, obligatorFirst: isCondoflow }),
    [personsById, isCondoflow]
  );
  // Read-only users (individual role) cannot create or change anything on the timeline.
  // Actions follow the role on the timeboard (shared/permissions.js): creating / editing needs `canEdit`,
  // pockets and timelines need `canManage`; `isReadOnly` (individual) also restricts the filters shown
  const { isReadOnly, canEdit, canManage, canPrint } = usePermissions();
  // Month ('yyyy-MM') whose closing is open
  const [closingMonth, setClosingMonth] = useState(null);
  const onOpenCreatePocket = canManage ? onOpenCreatePocketProp : undefined;
  const onEditPocket = canManage ? onEditPocketProp : undefined;
  const onDeletePocket = canManage ? onDeletePocketProp : undefined;
  const onAddEventForDate = canEdit ? onAddEventForDateProp : undefined;
  const onCompleteFloatingTask = canEdit ? onCompleteFloatingTaskProp : undefined;
  const onAddFloatingTask = canEdit ? onAddFloatingTaskProp : undefined;
  const onUpdateFloatingTaskPriority = canEdit ? onUpdateFloatingTaskPriorityProp : undefined;
  const onOpenAmortizationModal = canEdit ? onOpenAmortizationModalProp : undefined;
  const onOpenWithdrawModal = canEdit ? onOpenWithdrawModalProp : undefined;
  const onCreateTimeline = canManage ? onCreateTimelineProp : undefined;
  const dateLocale = language === 'en' ? enUS : pt;

  const isFinancialTimeline = [
    TimelineType.BALANCE,
    TimelineType.INCOME,
    TimelineType.WALLET,
    TimelineType.EXPENSE,
    TimelineType.INVESTMENT,
    TimelineType.LOAN
  ].includes(timeline.type);

  const isLoanTimelineOrTab = isLoanTimelineType(timeline.type);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatusFilters, setSelectedStatusFilters] = useState([]);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState(EventStatus.ALL);
  const [selectedEntityId, setSelectedEntityId] = useState(lockedEntityId);

  // Individual-role users are always filtered to their own entity
  React.useEffect(() => {
    if (lockedEntityId && String(selectedEntityId) !== String(lockedEntityId)) {
      setSelectedEntityId(lockedEntityId);
    }
  }, [lockedEntityId, selectedEntityId]);
  const [selectedLabelFilter] = useState(EventStatus.ALL);
  // Empty days / weeks / months are always shown (the sidebar toggle was removed)
  const showEmptyDays = true;
  // Period filter (year / month): show only that month or year instead of scrolling the whole timeline
  const [periodYear, setPeriodYear] = useState('');
  const [periodMonth, setPeriodMonth] = useState('');
  // Individual view: switches for the shared reminders / diary posts (on by default)
  const [showSharedReminders, setShowSharedReminders] = useState(true);
  const [showSharedPosts, setShowSharedPosts] = useState(true);
  const [monthProjectionMode, setMonthProjectionMode] = useState(MonthProjectionMode.REALIZED);
  const [collapsedSections, setCollapsedSections] = useState({
    timelines: false,
    status: false,
    integratedTimelines: false,
    categories: false,
    entities: false,
    period: false
  });

  // Receipt Modal and Generation Overlay State
  const {
    eventActions,
    generatingLabelKey,
    handleOpenReceipt,
    handleReceiptDateChange,
    handleReceiptPrint,
    handleReceiptSendEmail,
    handleReceiptPartsChange,
    handleSaveReceiptDate,
    handleSaveReceiptNumber,
    isGeneratingReceipt,
    receiptModalData,
    setGeneratingLabelKey,
    setIsGeneratingReceipt,
    setReceiptModalData
  } = useTimelineReceipts({
    activeTimeboard,
    currentUser,
    language,
    onCorrectEvent,
  onDuplicateEvent,
  onReactivateEvent,
    onPatchEventLocal,
    persons,
    showToast,
    t,
    timeline,
    timelines
  });

  const toggleSectionCollapse = (key) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const paletteTheme = useMemo(() => {
    // A timeline with no color takes its type's (as its header does)
    return getPaletteTheme(timeline?.color || getDefaultTimelineColor(timeline?.type), TimelineColor.PRIMARY);
  }, [timeline?.color, timeline?.type]);

  // State & Ref for New Timeline Dropdown
  const [isTimelineDropdownOpen, setIsTimelineDropdownOpen] = useState(false);
  const timelineDropdownRef = React.useRef(null);

  React.useEffect(() => {
    const handleClickOutside = (event) => {
      if (timelineDropdownRef.current && !timelineDropdownRef.current.contains(event.target)) {
        setIsTimelineDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Balance: categories of the side shown at the top (income or outflow categories; none in "all")
  const [selectedBalanceCategories, setSelectedBalanceCategories] = useState([]);

  // All / income / outflow mode chosen at the top (balance, wallet, account): kept only for that timeline
  const [flowChoice, setFlowChoice] = useState({ timelineId: null, mode: BalanceViewMode.ALL });

  React.useEffect(() => {
    setSelectedCategoryFilter(EventStatus.ALL);
    setSelectedWalletCategories([]);
    setSelectedBalanceCategories([]);
    setFlowChoice({ timelineId: null, mode: BalanceViewMode.ALL });
    setSelectedStatusFilters([]);
    setSelectedExpenseCategories([]);
    // The entity filter is intentionally kept when switching timelines.
  }, [timeline?.id]);

  const isFinancial = activeTimeboard?.type === TimeboardType.FINANCIAL || isFinancialTimeline;
  const isReminders = activeTimeboard?.type === TimeboardType.REMINDERS || normalizeTimelineType(timeline?.type) === TimelineType.REMINDER;

  const balanceTimeline = (timelines || []).find((tl) => tl && tl.type === TimelineType.BALANCE);
  const timeboardComputeStart = activeTimeboard?.computeFrom || activeTimeboard?.compute_from;
  const balanceComputeStart = balanceTimeline?.computeStartDate || balanceTimeline?.compute_start_date || balanceTimeline?.computeFrom || balanceTimeline?.compute_from;
  const timelineComputeStart = timeline?.computeStartDate || timeline?.compute_start_date || timeline?.computeFrom || timeline?.compute_from || timeline?.startDate || timeline?.start_date;
  const rawComputeStart = timeboardComputeStart || balanceComputeStart || timelineComputeStart;
  const computeFromMonth = rawComputeStart && String(rawComputeStart) !== '1900-01' && !String(rawComputeStart).startsWith('1900-01') && String(rawComputeStart) !== 'all'
    ? String(rawComputeStart).substring(0, 7)
    : null;

  const timelineOptions = useMemo(() => {
    return getTimelineDropdownOptions(timelines, t, activeTimeboard?.type);
  }, [timelines, t, activeTimeboard?.type]);

  // Multi-selection of timelines for Balance view (derived dynamically from real timelines)
  const availableCreditOptions = useMemo(() => {
    return (timelines || [])
      .filter(
        (t) =>
          t.type !== TimelineType.BALANCE &&
          t.type !== TimelineType.TODO &&
          t.type !== TimelineType.FOLLOWUP &&
          t.type !== TimelineType.DIARY &&
          t.type !== TimelineType.REMINDER &&
          t.status !== TimelineStatus.INACTIVE &&
          t.status !== 'inactive' &&
          t.status !== 'Inativo' &&
          t.isActive !== false
      )
      .map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color || TimelineColor.PRIMARY
      }));
  }, [timelines]);

  const inactiveTimelineIdSet = useMemo(() => {
    return new Set(
      (timelines || [])
        .filter((t) => t.status === TimelineStatus.INACTIVE || t.isActive === false)
        .map((t) => t.id)
    );
  }, [timelines]);

  const effectiveTimelines = useMemo(() => {
    if (Array.isArray(timelines) && timelines.length > 0) return timelines;
    if (Array.isArray(timeline?.timelines) && timeline.timelines.length > 0) return timeline.timelines;
    if (timeline) return [timeline];
    return [];
  }, [timelines, timeline]);


  const hasIncomeTimeline = useMemo(() => {
    return effectiveTimelines.some(
      (t) => isWalletTimelineType(t.type) &&
        t.status !== TimelineStatus.INACTIVE && t.isActive !== false
    );
  }, [effectiveTimelines]);

  // The wallet holds expenses too (the expense timeline is hidden when there is one)
  const hasExpenseTimeline = useMemo(() => {
    return effectiveTimelines.some(
      (t) => (normalizeTimelineType(t.type) === TimelineType.EXPENSE || isWalletTimelineType(t.type)) &&
        t.status !== TimelineStatus.INACTIVE && t.isActive !== false
    );
  }, [effectiveTimelines]);

  const hasInvestmentTimeline = useMemo(() => {
    return effectiveTimelines.some(
      (t) => normalizeTimelineType(t.type) === TimelineType.INVESTMENT &&
        t.status !== TimelineStatus.INACTIVE && t.isActive !== false
    );
  }, [effectiveTimelines]);

  const hasLoanTimeline = useMemo(() => {
    return effectiveTimelines.some(
      (t) => isLoanTimelineType(t.type) &&
        t.status !== TimelineStatus.INACTIVE && t.isActive !== false
    );
  }, [effectiveTimelines]);

  const isEventTimelineActive = (ev) => {
    if (!ev) return false;
    const tlId = ev.timelineId || ev.timelineOriginId;
    if (tlId && inactiveTimelineIdSet.has(tlId)) return false;
    return true;
  };

  const [selectedTimelineIds, setSelectedTimelineIds] = useState([]);

  const toggleTimelineSelection = (id) => {
    if (selectedTimelineIds.includes(id)) {
      setSelectedTimelineIds(selectedTimelineIds.filter((item) => item !== id));
    } else {
      setSelectedTimelineIds([...selectedTimelineIds, id]);
    }
  };

  const selectAllTimelines = () => {
    if (selectedTimelineIds.length === availableCreditOptions.length) {
      setSelectedTimelineIds([]);
    } else {
      setSelectedTimelineIds(availableCreditOptions.map((o) => o.id));
    }
  };

  // Multi-selection of status filters
  const toggleStatusFilter = (stId) => {
    if (stId === EventStatus.ALL) {
      setSelectedStatusFilters([]);
      return;
    }
    if (selectedStatusFilters.length === 0) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (selectedStatusFilters.includes(stId)) {
      setSelectedStatusFilters(selectedStatusFilters.filter((id) => id !== stId));
    } else {
      setSelectedStatusFilters([...selectedStatusFilters, stId]);
    }
  };

  const selectAllStatuses = () => {
    setSelectedStatusFilters([]);
  };

  // "Pending" also covers overdue events (there is no separate overdue filter)
  const getStatusFilterOptions = () => {
    if (isWalletTimelineType(timeline.type) || timeline.type === TimelineType.BALANCE) {
      return [
        { id: EventStatus.ALL, name: t('status.all'), icon: <Layers size={13} /> },
        { id: EventStatus.RECEIVED, name: t('status.received'), icon: <CheckCircle2 size={13} /> },
        { id: EventStatus.PENDING, name: t('status.pending'), icon: <Clock size={13} /> }
      ];
    }
    if ([TimelineType.EXPENSE, TimelineType.LOAN].includes(timeline.type) || isLoanTimelineType(timeline.type)) {
      return [
        { id: EventStatus.ALL, name: t('status.all'), icon: <Layers size={13} /> },
        { id: EventStatus.PAID, name: t('status.paid'), icon: <CheckCircle2 size={13} /> },
        { id: EventStatus.PENDING, name: t('status.pending'), icon: <Clock size={13} /> }
      ];
    }
    if (timeline.type === TimelineType.INVESTMENT) {
      return [
        { id: EventStatus.ALL, name: t('status.all'), icon: <Layers size={13} /> },
        { id: EventStatus.INVESTED, name: t('status.invested'), icon: <CheckCircle2 size={13} /> },
        { id: EventStatus.PENDING, name: t('status.pending'), icon: <Clock size={13} /> }
      ];
    }
    return [
      { id: EventStatus.ALL, name: t('status.all'), icon: <Layers size={13} /> },
      { id: EventStatus.IN_PROGRESS, name: t('status.inProgress'), icon: <Play size={13} /> },
      { id: EventStatus.COMPLETED, name: t('status.completed'), icon: <CheckCircle2 size={13} /> },
      { id: EventStatus.PLANNED, name: t('status.planned'), icon: <Calendar size={13} /> }
    ];
  };

  // Switch toggle renderer for sidebar filters
  const renderFilterSwitch = (checked, activeColor = 'var(--primary)') => <FilterSwitch checked={checked} color={activeColor} />;

  // Multi-selection of categories for Expense timeline
  const [selectedExpenseCategories, setSelectedExpenseCategories] = useState([]);
  const [selectedWalletCategories, setSelectedWalletCategories] = useState([]);
  // Outflows timeline filter: own expenses, expenses via savings and installments (empty = all)
  const [selectedOutflowTypes, setSelectedOutflowTypes] = useState([]);
  // All / income / outflow mode of the balance, wallet and account (state declared with the filters reset on a
  // timeline change): it only narrows the list, and every timeline change starts again at "all"
  const flowMode = flowChoice.timelineId === timeline.id ? flowChoice.mode : BalanceViewMode.ALL;
  const hasFlowModes = timeline.type === TimelineType.BALANCE || isWalletTimelineType(timeline.type) || timeline.type === TimelineType.INVESTMENT;
  const handleChangeBalanceMode = useCallback((mode) => {
    // Income and outflow categories differ: a new side starts with all of them
    setSelectedBalanceCategories([]);
    setFlowChoice({ timelineId: timeline.id, mode });
  }, [timeline.id]);
  // Condoflow individual view (an entity is filtered). The balance keeps its modes there: the person only
  // narrows the list, the header stays the board's
  const isEntityView = isCondoflow && Boolean(selectedEntityId);
  // (a member locked to their own unit keeps their individual header)
  const isBalancePersonView = timeline.type === TimelineType.BALANCE && isEntityView && !lockedEntityId;
  // The wallet and the account show everything in the person view (the person's own side switch rules there)
  const selectedBalanceMode = timeline.type === TimelineType.BALANCE
    ? (isEntityView && lockedEntityId ? BalanceViewMode.ALL : flowMode)
    : (hasFlowModes && !isEntityView ? flowMode : BalanceViewMode.ALL);
  // The switch shows the chosen mode at once; the header and the list follow with the deferred value, a
  // render React can interrupt, so the click never freezes the page on large timeboards
  const activeBalanceMode = useDeferredValue(selectedBalanceMode);

  const isCategoryFiltered =
    (timeline.type === TimelineType.EXPENSE && selectedExpenseCategories.length > 0) ||
    selectedWalletCategories.length > 0 ||
    (hasFlowModes && selectedBalanceMode !== BalanceViewMode.ALL && selectedBalanceCategories.length > 0) ||
    (timeline.type !== TimelineType.EXPENSE && selectedCategoryFilter !== EventStatus.ALL && selectedCategoryFilter !== 'all' && selectedCategoryFilter !== 'Todos');

  const isSearchActive = Boolean(searchQuery && searchQuery.trim().length > 0);

  const isListView = selectedStatusFilters.length > 0 || isCategoryFiltered || isSearchActive || Boolean(selectedEntityId);

  const resetAllFilters = () => {
    setSelectedStatusFilters([]);
    setSelectedExpenseCategories([]);
    setSelectedOutflowTypes([]);
    setSelectedCategoryFilter(EventStatus.ALL);
    setSelectedWalletCategories([]);
    setSelectedBalanceCategories([]);
    setSearchQuery('');
    setShowSharedReminders(true);
    setShowSharedPosts(true);
    setPeriodYear('');
    setPeriodMonth('');
  };

  const toggleExpenseCategory = (catId) => {
    if (!isListView) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (selectedExpenseCategories.length === 0) {
      setSelectedExpenseCategories([catId]);
    } else if (selectedExpenseCategories.includes(catId)) {
      const next = selectedExpenseCategories.filter((item) => item !== catId);
      setSelectedExpenseCategories(next);
    } else {
      const next = [...selectedExpenseCategories, catId];
      if (next.length === (isCondoflow ? CONDO_EXPENSE_CATEGORY_ITEMS : EXPENSE_CATEGORY_ITEMS).length) {
        setSelectedExpenseCategories([]);
      } else {
        setSelectedExpenseCategories(next);
      }
    }
  };

  // Multi-selection of wallet categories ("all" clears it)
  const toggleWalletCategory = (catId) => {
    if (!isListView && catId !== EventStatus.ALL) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setSelectedWalletCategories((prev) => {
      if (catId === EventStatus.ALL) return [];
      const next = prev.includes(catId) ? prev.filter((item) => item !== catId) : [...prev, catId];
      const categoryCount = availableCategoryOptions.filter((option) => option.id !== EventStatus.ALL).length;
      return categoryCount > 1 && next.length === categoryCount ? [] : next;
    });
  };

  const selectAllExpenseCategories = () => {
    setSelectedExpenseCategories([]);
  };

  // Agrupamento fixo mensal por agora
  const [groupBy, setGroupBy] = useState('mes');



  // Automatically update aggregation view when timeline periodicity changes & ensure valid grouping
  // Keep grouping locked to monthly
  React.useEffect(() => {
    setGroupBy('mes');
  }, [timeline.id]);


  const { userInteractedRef } = useTimelinePosition({
    timelineId: timeline?.id,
    eventsCount: timeline?.events?.length,
    activeFinancialTab,
    isListView
  });

  // Reference to Today: a stable object for the whole day, so the memoized lists below are not rebuilt on
  // every render (a new Date() each render invalidated all of them)
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const todayDate = useMemo(() => parseISO(todayStr), [todayStr]);

  // Extract pending floating tasks (tasks without a fixed date that are not completed)
  const allEvents = timeline.events || EMPTY_EVENTS;

  const personsRef = React.useRef(persons);
  personsRef.current = persons;

  const isEventMatchingEntity = useCallback((ev, targetEntityId) => eventMatchesEntity(ev, targetEntityId, personsRef.current), []);

  const pendingFloatingTasks = useMemo(() => {
    return allEvents.filter((ev) => {
      if (!isFloatingTask(ev)) return false;
      if (selectedEntityId && !isEventMatchingEntity(ev, selectedEntityId)) return false;
      return true;
    });
  }, [allEvents, selectedEntityId, isEventMatchingEntity]);

  // Events that belong on the timeline (have dates, or completed, or non-floating); memoized so every list
  // derived from it is only rebuilt when the events change
  const timelineEvents = useMemo(() => allEvents.filter((ev) => !isFloatingTask(ev)), [allEvents]); // eslint-disable-line react-hooks/exhaustive-deps


  // Helper to test if an event belongs to this timeline's scope
  const isEventBelongingToCurrentTimeline = useCallback((ev) => eventBelongsToTimeline(ev, timeline.id, timeline.type), [timeline.id, timeline.type]);

  // Extract unique entities referenced across timeline events
  const timelineEntities = useMemo(
    () => collectTimelineEntities(timelineEvents, isEventBelongingToCurrentTimeline, persons),
    [timelineEvents, isEventBelongingToCurrentTimeline, persons]
  );

  const {
    entityBoardEvents,
    entityDirection,
    entityDirectionMode,
    entityEvents,
    entityYearEvents,
    handleBuildHistoryHtml,
    handleOpenClearance,
    hasBothEntityDirections,
    isHistoryOpen,
    selectedEntity,
    setChosenEntityDirection,
    setIsHistoryOpen
  } = useTimelineEntityView({
    selectedEntityId,
    setSelectedEntityId,
    lockedEntityId,
    persons,
    timelineEntities,
    todayDate,
    todayStr,
    timeline,
    timelineEvents,
    isEventBelongingToCurrentTimeline,
    isEventMatchingEntity,
    activeTimeboard,
    currentUser,
    language,
    t,
    computeFromMonth,
    isEntityView,
    entityBalanceMode: selectedBalanceMode,
    setGeneratingLabelKey,
    setIsGeneratingReceipt,
    setReceiptModalData
  });


  const getEntityIcon = (type) => {
    if (type === PersonType.ORGANIZATION) return <Building2 size={13} style={{ color: TimelineColor.CYAN }} />;
    if (type === PersonType.MEMBER) return <UserCheck size={13} style={{ color: TimelineColor.SUCCESS }} />;
    return <User size={13} style={{ color: TimelineColor.PRIMARY }} />;
  };

  // Only display categories in the sidebar filter that have at least one existing event
  const availableExpenseCategoryItems = useMemo(() => {
    if (!timelineEvents || timelineEvents.length === 0) return [];
    const presentCategories = new Set(
      timelineEvents
        .filter((ev) => !ev.isDeleted)
        .map((ev) => ev.category || ev.expenseCategory || ev.type)
        .filter(Boolean)
        // Condoflow: categories outside its own list are shown as "Other"
        .map((cat) => (isCondoflow && !CONDO_EXPENSE_CATEGORY_IDS.includes(cat) ? ExpensesEventCategory.OTHER : cat))
    );
    return (isCondoflow ? CONDO_EXPENSE_CATEGORY_ITEMS : EXPENSE_CATEGORY_ITEMS).filter((cat) => presentCategories.has(cat.id));
  }, [timelineEvents, isCondoflow]);

  // Balance person view: the board header keeps the person's documents; the clearance waits until they owe nothing
  const balancePersonDocuments = useMemo(() => {
    if (!isBalancePersonView) return null;
    const timelineTypeMap = new Map((timeline.boardTimelines || timeline.timelines || []).map((tl) => [String(tl.id), tl.type]));
    return { hasOpenDebt: openObligationsTotal(entityBoardEvents, timelineTypeMap, entityDirectionToBalanceMode(entityDirection)) > 0 };
  }, [isBalancePersonView, timeline.boardTimelines, timeline.timelines, entityBoardEvents, entityDirection]);

  // Category filter of the balance, wallet and account: the categories of the side chosen at the top that their
  // movements have (none in "all")
  const balanceCategoryItems = useMemo(() => {
    if (!hasFlowModes || selectedBalanceMode === BalanceViewMode.ALL) return [];
    const timelineTypeMap = new Map((timeline.boardTimelines || timeline.timelines || []).map((tl) => [String(tl.id), tl.type]));
    // In the person view only that person's categories; the wallet and the account only their own movements
    const source = selectedEntityId
      ? entityEvents
      : (timeline.type === TimelineType.BALANCE ? timelineEvents : timelineEvents.filter((ev) => isEventBelongingToCurrentTimeline(ev)));
    const present = presentBalanceCategories(source, { timelineTypeMap, mode: selectedBalanceMode, known: balanceKnownCategories(isCondoflow) });
    const isIncome = selectedBalanceMode === BalanceViewMode.INCOME;
    const incomeMeta = isCondoflow ? CONDO_INCOME_CATEGORY_META : INCOME_CATEGORY_META;
    const meta = isIncome ? flowIncomeCategoryMeta(isCondoflow) : (isCondoflow ? CONDO_EXPENSE_CATEGORY_META : EXPENSE_CATEGORY_META);
    // The account's own deposit categories (a refund) are named as the account names them
    const labelOf = (id) => {
      if (!isIncome) return t(`${isCondoflow ? 'condoExpenseCategories' : 'expenseCategories'}.${id}`);
      return incomeMeta[id] ? t(`incomeCategories.${id}`) : t(`investmentCategories.${id}`);
    };
    const items = Object.entries(meta)
      .filter(([id]) => present.has(id))
      .map(([id, { icon, color }]) => ({ id, icon, color, label: labelOf(id) }));
    if (!isIncome && present.has(MovementKind.LOAN_INSTALLMENT)) {
      items.push({ id: MovementKind.LOAN_INSTALLMENT, icon: CreditCard, color: TimelineColor.LOAN, label: t('incomeHeader.loansSlice') });
    }
    return items;
  }, [hasFlowModes, timeline.type, timeline.boardTimelines, timeline.timelines, selectedBalanceMode, timelineEvents, isEventBelongingToCurrentTimeline, selectedEntityId, entityEvents, isCondoflow, t]);

  const availableCategoryOptions = useMemo(() => {
    if (timeline.type === TimelineType.INVESTMENT) {
      const pocketOptions = (pockets || []).map((p) => ({
        id: p.id,
        name: p.name,
        icon: <PiggyBank size={13} style={{ color: p.color || timeline.color || TimelineColor.INVESTMENT }} />,
        matches: (ev) => ev.pocketId === p.id || ev.pocket_id === p.id
      }));

      return [
        { id: EventStatus.ALL, name: t('pocket.allPockets'), icon: <Layers size={13} /> },
        { id: GENERAL_SPACE_KEY, name: t('account.general'), icon: <Landmark size={13} style={{ color: timeline.color || TimelineColor.INVESTMENT }} /> },
        ...pocketOptions
      ];
    }

    if (!timelineEvents || timelineEvents.length === 0) {
      const allTitle = isWalletTimelineType(timeline.type)
        ? t('category.all')
        : t('category.allTypes');
      return [{ id: EventStatus.ALL, name: allTitle, icon: <Layers size={13} /> }];
    }

    let allOptions = [];
    if (timeline.type === TimelineType.LOAN) {
      allOptions = [
        {
          id: EventType.LOAN_INSTALLMENT,
          name: t('category.loanInstallment'),
          icon: <CreditCard size={13} />,
          matches: (ev) => ev.eventType === EventType.LOAN_INSTALLMENT || ev.category === 'parcela_emprestimo' || ev.category === LoanEventCategory.LOAN_INSTALLMENT || (ev.isSystemLoanEvent && ev.eventType !== EventType.AMORTIZATION && ev.category !== 'amortizacao')
        },
        {
          id: EventType.AMORTIZATION,
          name: t('category.amortization'),
          icon: <TrendingDown size={13} />,
          matches: (ev) => ev.eventType === EventType.AMORTIZATION || ev.category === 'amortizacao' || ev.category === 'amortization' || ev.category === LoanEventCategory.AMORTIZATION || ev.category === AmortizationEventCategory.REDUCE_TERM || ev.category === AmortizationEventCategory.REDUCE_INSTALLMENT || ev.category === AmortizationStrategy.REDUCE_TERM || ev.category === AmortizationStrategy.REDUCE_INSTALLMENT
        }
      ];
    } else if (isWalletTimelineType(timeline.type)) {
      allOptions = [
        {
          id: IncomeEventCategory.SALARY,
          name: t('incomeCategories.salary'),
          icon: <DollarSign size={13} style={{ color: TimelineColor.SUCCESS }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            return c === IncomeEventCategory.SALARY || c === 'salario';
          }
        },
        {
          id: IncomeEventCategory.MEAL_ALLOWANCE,
          name: t('incomeCategories.meal_allowance'),
          icon: <Utensils size={13} style={{ color: TimelineColor.WARNING }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            return c === IncomeEventCategory.MEAL_ALLOWANCE || c === 'subsidio_alimentacao';
          }
        },
        {
          id: IncomeEventCategory.BONUS,
          name: t('incomeCategories.bonus'),
          icon: <Sparkles size={13} style={{ color: TimelineColor.PURPLE }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            return c === IncomeEventCategory.BONUS;
          }
        },
        {
          id: IncomeEventCategory.FREELANCE,
          name: t('incomeCategories.freelance'),
          icon: <Zap size={13} style={{ color: TimelineColor.CYAN }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            return c === IncomeEventCategory.FREELANCE || c === 'freelancer';
          }
        },
        {
          id: IncomeEventCategory.INVESTMENT_RETURN,
          name: t('incomeCategories.investment_return'),
          icon: <TrendingUp size={13} style={{ color: TimelineColor.BLUE }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            return c === IncomeEventCategory.INVESTMENT_RETURN || c === 'rendimentos' || c === 'dividendos';
          }
        },
        {
          id: IncomeEventCategory.RECURRING_INCOME,
          name: t('incomeCategories.recurring_income'),
          icon: <Repeat size={13} style={{ color: TimelineColor.EMERALD }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            return c === IncomeEventCategory.RECURRING_INCOME || c === 'renda_recorrente' || c === 'recurring';
          }
        },
        {
          id: IncomeEventCategory.CONDO_PAYMENT,
          name: t('incomeCategories.condo_payment'),
          icon: <Home size={13} style={{ color: TimelineColor.CONDOFLOW }} />,
          matches: (ev) => (ev.category || '').toLowerCase() === IncomeEventCategory.CONDO_PAYMENT
        },
        {
          id: IncomeEventCategory.RESERVE_FUND,
          name: t('incomeCategories.reserve_fund'),
          icon: <ShieldCheck size={13} style={{ color: TimelineColor.INVESTMENT }} />,
          matches: (ev) => (ev.category || '').toLowerCase() === IncomeEventCategory.RESERVE_FUND
        },
        {
          id: IncomeEventCategory.OTHER,
          name: t('incomeCategories.other'),
          icon: <Tag size={13} style={{ color: TimelineColor.SLATE }} />,
          matches: (ev) => {
            const c = (ev.category || '').toLowerCase();
            const allKnown = Object.values(IncomeEventCategory).map((v) => v.toLowerCase());
            return c === IncomeEventCategory.OTHER || !allKnown.includes(c);
          }
        }
      ];
    } else {
      allOptions = [
        { id: 'schedule', name: t('category.schedule'), icon: <Calendar size={13} />, matches: (ev) => ev.category === 'schedule' || ev.eventType === 'schedule' },
        { id: 'repetitive', name: t('category.repetitive'), icon: <Repeat size={13} />, matches: (ev) => ev.category === 'repetitive' || ev.eventType === 'repetitive' },
        { id: 'task', name: t('category.task'), icon: <Pin size={13} />, matches: (ev) => ev.category === 'task' || ev.eventType === 'task' },
        { id: 'note', name: t('category.note'), icon: <FileText size={13} />, matches: (ev) => ev.category === 'note' || ev.eventType === 'note' }
      ];
    }

    const filteredOptions = allOptions.filter((opt) =>
      timelineEvents.some((ev) => !ev.isDeleted && (opt.matches ? opt.matches(ev) : (ev.category === opt.id || ev.eventType === opt.id)))
    );

    const allTitle = isWalletTimelineType(timeline.type)
      ? t('category.all')
      : t('category.allTypes');

    return [
      { id: EventStatus.ALL, name: allTitle, icon: <Layers size={13} /> },
      ...filteredOptions
    ];
  }, [timelineEvents, timeline.type, timeline.color, pockets, t]);

  const isBalancoView = timeline.type === TimelineType.BALANCE;

  // Determine earliest and latest dates in timeline dynamically
  const currentMonthStart = useMemo(() => startOfMonth(todayDate), [todayDate]);
  const currentMonthEnd = useMemo(() => endOfMonth(todayDate), [todayDate]);

  const effectivePastYears = Math.max(1, pastHorizonYears);
  // Events are shown from the month they start in: extend the past horizon to the earliest event of this timeline
  const earliestEventDate = useMemo(() => {
    let earliest = null;
    timelineEvents.forEach((ev) => {
      if (!ev || !ev.date || ev.isDeleted || !isEventBelongingToCurrentTimeline(ev)) return;
      if (!earliest || ev.date < earliest) earliest = ev.date;
    });
    return earliest;
  }, [timelineEvents, isEventBelongingToCurrentTimeline]);
  const defaultStartDateObj = useMemo(() => {
    const horizonStart = subMonths(currentMonthStart, effectivePastYears * 12);
    const earliestEventMonthStart = earliestEventDate ? startOfMonth(parseISO(earliestEventDate)) : null;
    return earliestEventMonthStart && earliestEventMonthStart < horizonStart ? earliestEventMonthStart : horizonStart;
  }, [currentMonthStart, effectivePastYears, earliestEventDate]);

  // Selected period: a year (optionally with a month) renders only that range;
  // a month alone (e.g. every August) renders that month of every year up to the current one
  const isPeriodActive = periodYear !== '' || periodMonth !== '';
  // "Load more months" buttons that still add something to the chosen period
  const loadMore = periodLoadMore({ periodYear, periodMonth });
  const periodMonthIndex = periodMonth !== '' ? Number(periodMonth) : null;
  const periodRange = useMemo(() => {
    if (!periodYear) return null;
    const year = Number(periodYear);
    const start = periodMonth !== '' ? new Date(year, Number(periodMonth), 1) : new Date(year, 0, 1);
    const end = periodMonth !== '' ? endOfMonth(start) : new Date(year, 11, 31);
    return { start, end, startStr: format(start, 'yyyy-MM-dd'), endStr: format(end, 'yyyy-MM-dd') };
  }, [periodYear, periodMonth]);

  // Future months are only rendered on demand: the timeline opens on the current month and each click on
  // "load future months" shows 12 more. The data keeps being loaded ahead (header projections need it);
  // when the months shown go past the loaded horizon, more data is loaded too.
  const [shownFutureMonths, setShownFutureMonths] = useShownFutureMonths(timeline.id);
  // Years available in the period filter: from the calculation start (or the earliest event of this timeline)
  // up to the last month shown, so a year of future months loaded can be chosen too
  const lastShownYear = addMonths(todayDate, shownFutureMonths).getFullYear();
  const periodYearOptions = useMemo(() => periodYearsOf({
    currentYear: todayDate.getFullYear(),
    computeFromMonth,
    eventDates: timelineEvents.filter((ev) => ev?.date && isEventBelongingToCurrentTimeline(ev)).map((ev) => ev.date),
    lastShownYear
  }), [timelineEvents, isEventBelongingToCurrentTimeline, computeFromMonth, lastShownYear]); // eslint-disable-line react-hooks/exhaustive-deps
  // Month right below the button and its place on the screen when the button was clicked
  const loadMoreAnchorRef = React.useRef(null);
  const handleShowMoreFuture = useCallback(() => {
    const anchorNode = document.querySelector('[data-month-key]');
    loadMoreAnchorRef.current = anchorNode
      ? { monthKey: anchorNode.dataset.monthKey, top: anchorNode.getBoundingClientRect().top }
      : null;
    userInteractedRef.current = false;
    const next = shownFutureMonths + FUTURE_MONTHS_STEP;
    setShownFutureMonths(next);
    // One year ahead of what is shown, so the next click does not wait
    if (next >= Math.max(1, futureHorizonYears) * 12) onLoadMoreFuture?.();
  }, [shownFutureMonths, setShownFutureMonths, futureHorizonYears, onLoadMoreFuture]);

  // The new months enter above: keep the months already shown at the same place on the screen. The new rows get
  // their real height in steps; the observer runs before each paint, so the corrections are never seen
  React.useLayoutEffect(() => {
    const anchor = loadMoreAnchorRef.current;
    loadMoreAnchorRef.current = null;
    const node = anchor && document.querySelector(`[data-month-key="${anchor.monthKey}"]`);
    if (!node) return undefined;

    const root = document.documentElement;
    let observer = null;
    const stop = () => {
      observer?.disconnect();
      root.style.overflowAnchor = '';
    };
    const keepInPlace = () => {
      if (userInteractedRef.current) {
        stop();
        return;
      }
      const shift = node.getBoundingClientRect().top - anchor.top;
      if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
    };

    // The browser's own scroll anchoring would add its correction to this one
    root.style.overflowAnchor = 'none';
    keepInPlace();
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(keepInPlace);
      observer.observe(node.parentElement);
    }
    const timeoutId = setTimeout(stop, LOAD_MORE_SETTLE_MS);
    return () => {
      clearTimeout(timeoutId);
      stop();
    };
  }, [shownFutureMonths]);

  const startDateObj = periodRange ? periodRange.start : defaultStartDateObj;
  const maxDateObj = useMemo(() => (periodRange
    ? periodRange.end
    : (periodMonthIndex !== null ? new Date(todayDate.getFullYear(), 11, 31) : addMonths(currentMonthEnd, shownFutureMonths))
  ), [periodRange, periodMonthIndex, todayDate, currentMonthEnd, shownFutureMonths]);

  // A search made only of digits (optionally prefixed by "REC") also finds the receipt number of the occurrence
  const matchesReceiptNumber = (ev, query) => {
    const receiptNumber = ev.cont_year ?? ev.contYear;
    if (receiptNumber == null || Number(receiptNumber) <= 0) return false;
    const match = String(query).trim().match(/^(?:rec\.?\s*)?(\d+)$/i);
    return Boolean(match) && String(receiptNumber).includes(match[1]);
  };

  // Filter events based on search query, status, category, and label
  const {
    filteredEvents
  } = useTimelineFilteredEvents({
    activeFinancialTab,
    balanceMode: activeBalanceMode,
    entityDirectionMode,
    computeFromMonth,
    isCondoflow,
    isEventMatchingEntity,
    isFinancialTimeline,
    isListView,
    isPeriodActive,
    matchesReceiptNumber,
    maxDateObj,
    periodMonthIndex,
    periodRange,
    searchQuery,
    selectedCategoryFilter,
    selectedEntityId,
    selectedExpenseCategories,
    selectedWalletCategories,
    selectedBalanceCategories,
    selectedLabelFilter,
    selectedOutflowTypes,
    selectedStatusFilters,
    selectedTimelineIds,
    showSharedPosts,
    showSharedReminders,
    startDateObj,
    timeline,
    timelineEvents,
    todayDate,
    todayStr
  });

  // Shared notice types present in this timeline and the color of their own timeline
  const sharedNoticeToggles = useMemo(() => {
    const colors = new Map();
    timelineEvents.forEach((ev) => {
      if (ev.isSharedNotice && !colors.has(ev.timelineType)) {
        colors.set(ev.timelineType, ev.timelineOriginColor || getDefaultTimelineColor(ev.timelineType));
      }
    });
    return [
      { type: TimelineType.REMINDER, label: t('timeline.reminders'), isOn: showSharedReminders, toggle: () => setShowSharedReminders((v) => !v) },
      { type: TimelineType.DIARY, label: t('timeline.posts'), isOn: showSharedPosts, toggle: () => setShowSharedPosts((v) => !v) }
    ]
      .filter((item) => colors.has(item.type))
      .map((item) => ({ ...item, color: colors.get(item.type) }));
  }, [timelineEvents, showSharedReminders, showSharedPosts, t]);


  // Map events by date (YYYY-MM-DD)
  const eventsByDate = useMemo(() => {
    const map = {};
    filteredEvents.forEach((ev) => {
      if (!map[ev.date]) {
        map[ev.date] = [];
      }
      map[ev.date].push(ev);
    });
    Object.values(map).forEach((list) => {
      list.sort(dayComparator);
    });
    return map;
  }, [filteredEvents, dayComparator]);

  // Generate array of days only when day-view is active
  const daysArray = useMemo(() => {
    if (groupBy !== 'day') return [];
    if (!showEmptyDays) {
      const datesSet = new Set(Object.keys(eventsByDate));
      datesSet.add(todayStr);
      return Array.from(datesSet)
        .sort((a, b) => b.localeCompare(a))
        .map((dStr) => {
          try {
            return parseISO(dStr);
          } catch {
            return todayDate;
          }
        });
    }
    try {
      const daysAscending = eachDayOfInterval({
        start: startDateObj,
        end: maxDateObj
      });
      return daysAscending.reverse();
    } catch {
      return [todayDate];
    }
  }, [groupBy, showEmptyDays, eventsByDate, todayStr, startDateObj.getTime(), maxDateObj.getTime(), todayDate]);

  // ========================================================
  // RENDER ENGINES BY GROUPBY MODE
  // ========================================================




  // Month-by-month flows from the shared financial engine (shared/finance): one pass over the events,
  // references and cancelled movements excluded, scoped to the active timelines / entity / selected lines
  const {
    monthlyFlows,
    monthExpensesRealizedMap,
    monthExpensesTotalMap,
    monthIncomeRealizedMap,
    monthIncomeTotalMap,
    monthInvestmentsDeductionsMap,
    monthInvestmentsDeductionsRealizedMap,
    monthInvestmentsExternalMap,
    monthInvestmentsExternalRealizedMap,
    monthInvestmentsRealizedMap,
    monthInvestmentsTotalMap,
    monthLoansRealizedMap,
    monthLoansTotalMap
  } = useTimelineMonthlyFlows({
    computeFromMonth,
    effectiveTimelines,
    inactiveTimelineIdSet,
    isEventMatchingEntity,
    isEventTimelineActive,
    selectedEntityId,
    selectedTimelineIds,
    timeline,
    timelineEvents,
    timelines
  });

  const monthsList = useMemo(() => {
    const monthMap = new Map();

    try {
      const allMonthsDesc = eachMonthOfInterval({
        start: startDateObj,
        end: maxDateObj
      }).reverse().filter((mDate) => periodMonthIndex === null || mDate.getMonth() === periodMonthIndex);

      allMonthsDesc.forEach((mDate) => {
        const monthKey = format(mDate, 'yyyy-MM');
        monthMap.set(monthKey, {
          monthDate: mDate,
          events: [],
          groupedDateEvents: []
        });
      });
    } catch {
      monthMap.set(format(todayDate, 'yyyy-MM'), { monthDate: todayDate, events: [], groupedDateEvents: [] });
    }

    filteredEvents.forEach((ev) => {
      if (!ev || !ev.date) return;
      const monthKey = ev.date.substring(0, 7);
      if (monthMap.has(monthKey)) {
        monthMap.get(monthKey).events.push(ev);
      }
    });

    monthMap.forEach((mEntry) => {
      mEntry.events.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        const timeA = a.time || '00:00';
        const timeB = b.time || '00:00';
        if (timeA !== timeB) return timeB.localeCompare(timeA);
        const titleCmp = (b.title || '').localeCompare(a.title || '');
        if (titleCmp !== 0) return titleCmp;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });
      mEntry.groupedDateEvents = groupEventsByDate(mEntry.events, dayComparator);
    });

    return Array.from(monthMap.values());
  }, [filteredEvents, startDateObj, maxDateObj, todayDate, periodMonthIndex, dayComparator]);






  return (
    <EventActionsProvider value={eventActions}>
    <div className="timeline-workspace-layout">
      {/* 🧭 Left Unified Sidebar Cockpit */}
      <TimelineSidebar
        timeboards={timeboards}
        activeTimeboard={activeTimeboard}
        activeTimeboardId={activeTimeboardId || activeTimeboard?.id}
        onSelectTimeboard={onSelectTimeboard}
        onOpenEditTimeboard={onOpenEditTimeboard}
        onOpenCreateTimeboard={onOpenCreateTimeboard}
        onNavigateToHub={onNavigateToHub}
        currentUser={currentUser}
        activeFinancialTab={activeFinancialTab}
          availableCategoryOptions={availableCategoryOptions}
          availableCreditOptions={availableCreditOptions}
          availableExpenseCategoryItems={availableExpenseCategoryItems}
          collapsedSections={collapsedSections}
          getEntityIcon={getEntityIcon}
          getStatusFilterOptions={getStatusFilterOptions}
          isCondoflow={isCondoflow}
          isListView={isListView}
          isPeriodActive={isPeriodActive}
          isReadOnly={isReadOnly}
          isTimelineDropdownOpen={isTimelineDropdownOpen}
          onCreateTimeline={onCreateTimeline}
          onNavigateToTimeline={onNavigateToTimeline}
          onSelectFinancialTab={onSelectFinancialTab}
          periodMonth={periodMonth}
          periodYear={periodYear}
          periodYearOptions={periodYearOptions}
          renderFilterSwitch={renderFilterSwitch}
          searchQuery={searchQuery}
          selectAllExpenseCategories={selectAllExpenseCategories}
          selectAllStatuses={selectAllStatuses}
          selectAllTimelines={selectAllTimelines}
          selectedCategoryFilter={selectedCategoryFilter}
          selectedEntityId={selectedEntityId}
          selectedExpenseCategories={selectedExpenseCategories}
          selectedWalletCategories={selectedWalletCategories}
          toggleWalletCategory={toggleWalletCategory}
          balanceCategoryItems={balanceCategoryItems}
          selectedBalanceCategories={selectedBalanceCategories}
          setSelectedBalanceCategories={setSelectedBalanceCategories}
          selectedOutflowTypes={selectedOutflowTypes}
          selectedStatusFilters={selectedStatusFilters}
          selectedTimelineIds={selectedTimelineIds}
          setIsTimelineDropdownOpen={setIsTimelineDropdownOpen}
          setPeriodMonth={setPeriodMonth}
          setPeriodYear={setPeriodYear}
          setSearchQuery={setSearchQuery}
          setSelectedCategoryFilter={setSelectedCategoryFilter}
          setSelectedEntityId={setSelectedEntityId}
          setSelectedExpenseCategories={setSelectedExpenseCategories}
          setSelectedOutflowTypes={setSelectedOutflowTypes}
          t={t}
          timeline={timeline}
          timelineDropdownRef={timelineDropdownRef}
          timelineEntities={timelineEntities}
          timelineOptions={timelineOptions}
          timelines={timelines}
          toggleExpenseCategory={toggleExpenseCategory}
          toggleSectionCollapse={toggleSectionCollapse}
          toggleStatusFilter={toggleStatusFilter}
          toggleTimelineSelection={toggleTimelineSelection}
        />

      {/* 📜 Right Timeline Content Stream */}
      <div className="timeline-content-stream">
        {/* Sticky Header Dock */}
        <div className="sticky-header-dock">
          {React.isValidElement(headerComponent)
            ? React.cloneElement(headerComponent, {
              balanceMode: activeBalanceMode,
              selectedBalanceMode,
              // The balance always has its switch; the wallet and the account outside the person view
              onChangeBalanceMode: timeline.type === TimelineType.BALANCE || (hasFlowModes && !isEntityView) ? handleChangeBalanceMode : undefined,
              // Individual view: the entity's side (owes / has to receive) and its switch
              entityDirection,
              entityDirectionMode,
              onChangeEntityDirection: hasBothEntityDirections ? setChosenEntityDirection : undefined,
              // The balance header always shows the board's figures: its modes and the person only narrow the list
              filteredEvents: timeline.type === TimelineType.BALANCE
                ? undefined
                : Boolean(selectedEntityId) || (timeline.type === TimelineType.EXPENSE && selectedExpenseCategories.length > 0) || (timeline.type === TimelineType.INVESTMENT && selectedCategoryFilter !== EventStatus.ALL && selectedCategoryFilter !== 'all' && selectedCategoryFilter !== 'Todos') || selectedWalletCategories.length > 0 ? filteredEvents : undefined,
              events: selectedEntityId && !isBalancePersonView ? filteredEvents : undefined,
              allEvents: undefined,
              selectedExpenseCategories: timeline.type === TimelineType.EXPENSE ? selectedExpenseCategories : undefined,
              selectedCategoryFilter: timeline.type === TimelineType.INVESTMENT ? selectedCategoryFilter : undefined,
              selectedPocketId: timeline.type === TimelineType.INVESTMENT && selectedCategoryFilter !== EventStatus.ALL && selectedCategoryFilter !== 'all' && selectedCategoryFilter !== 'Todos' ? selectedCategoryFilter : undefined,
              // The balance header in the person view is the board's: as if nobody were chosen
              selectedEntityId: isBalancePersonView ? null : selectedEntityId,
              personDocuments: balancePersonDocuments,
              selectedEntity,
              entityEvents,
              entityYearEvents,
              onOpenClearance: handleOpenClearance,
              entityBoardEvents,
              onOpenHistory: () => setIsHistoryOpen(true),
              monthlyFlows,
              hasExpenseTimeline,
              hasLoanTimeline,
              hasIncomeTimeline,
              hasInvestmentTimeline,
              computeFromMonth
            })
            : headerComponent}
        </div>

        {/* Pending tasks stack: tasks and projects only (not the financial timelines, the reminders or the posts) */}
        {!isFinancialTimeline && canEdit && !TASKLESS_TIMELINE_TYPES.includes(normalizeTimelineType(timeline?.type)) && (
          <FloatingTaskStack
            pendingTasks={pendingFloatingTasks}
            onCompleteTask={onCompleteFloatingTask}
            onAddFloatingTask={onAddFloatingTask}
            onUpdatePriority={onUpdateFloatingTaskPriority}
            onToggleTask={onToggleTask}
            onAddChecklistItem={onAddChecklistItem}
            onDeleteChecklistItem={onDeleteChecklistItem}
          />
        )}

        {/* Render Selected Timeline View or Filtered Status/Category/Search Stack List */}
        <div key={`${timeline.id}-${activeFinancialTab || 'all'}-${groupBy}-${selectedStatusFilters.join(',')}-${selectedExpenseCategories.join(',')}-${selectedWalletCategories.join(',')}-${selectedBalanceCategories.join(',')}-${selectedCategoryFilter}-${searchQuery}-${selectedEntityId || ''}`} className="timeline-view-wrapper">
          {isListView ? (
            <TimelineFilteredListView
              activeFinancialTab={activeFinancialTab}
              activeTimeboard={activeTimeboard}
              dayComparator={dayComparator}
              effectiveTimelines={effectiveTimelines}
              filteredEvents={filteredEvents}
              handleOpenReceipt={handleOpenReceipt}
              isBalancoView={isBalancoView}
              isFinancialTimeline={isFinancialTimeline}
              isLoanTimelineOrTab={isLoanTimelineOrTab}
              isReminders={isReminders}
              onAddChecklistItem={onAddChecklistItem}
              onAddEventForDate={onAddEventForDate}
              onDeleteChecklistItem={onDeleteChecklistItem}
              onDeleteEvent={onDeleteEvent}
              onEditEvent={onEditEvent}
              onNavigateToTimeline={onNavigateToTimeline}
              onOpenCreatePocket={onOpenCreatePocket}
              onOpenEditInstallment={onOpenEditInstallment}
              onPayUpToHere={onPayUpToHere}
              onToggleLoanPayment={onToggleLoanPayment}
              onToggleTask={onToggleTask}
              onUpdateEventDirect={onUpdateEventDirect}
              paletteTheme={paletteTheme}
              resetAllFilters={resetAllFilters}
              sharedNoticeToggles={sharedNoticeToggles}
              t={t}
              timeline={timeline}
              timelines={timelines}
              todayStr={todayStr}
            />
          ) : (
            <>
              {groupBy === 'semana' && <TimelineWeekView
                activeFinancialTab={activeFinancialTab}
                dateLocale={dateLocale}
                dayComparator={dayComparator}
                effectiveTimelines={effectiveTimelines}
                filteredEvents={filteredEvents}
                handleOpenReceipt={handleOpenReceipt}
                language={language}
                onAddEventForDate={onAddEventForDate}
                onDeleteEvent={onDeleteEvent}
                onEditEvent={onEditEvent}
                onLoadMoreFuture={loadMore.future && onLoadMoreFuture ? handleShowMoreFuture : undefined}
                onLoadMorePast={loadMore.past ? onLoadMorePast : undefined}
                onNavigateToTimeline={onNavigateToTimeline}
                onOpenEditInstallment={onOpenEditInstallment}
                onPayUpToHere={onPayUpToHere}
                onToggleLoanPayment={onToggleLoanPayment}
                onToggleTask={onToggleTask}
                onUpdateEventDirect={onUpdateEventDirect}
                persons={persons}
                showEmptyDays={showEmptyDays}
                t={t}
                timeline={timeline}
                timelines={timelines}
                todayDate={todayDate}
              />}
              {groupBy === 'mes' && <TimelineMonthView
                activeFinancialTab={activeFinancialTab}
                activeTimeboard={activeTimeboard}
                computeFromMonth={computeFromMonth}
                dateLocale={dateLocale}
                dayComparator={dayComparator}
                effectiveTimelines={effectiveTimelines}
                handleOpenReceipt={handleOpenReceipt}
                hasExpenseTimeline={hasExpenseTimeline}
                hasIncomeTimeline={hasIncomeTimeline}
                hasInvestmentTimeline={hasInvestmentTimeline}
                hasLoanTimeline={hasLoanTimeline}
                isBalancoView={isBalancoView}
                isFinancial={isFinancial}
                isFinancialTimeline={isFinancialTimeline}
                isLoanTimelineOrTab={isLoanTimelineOrTab}
                isReadOnly={isReadOnly}
                isReminders={isReminders}
                monthlyFlows={monthlyFlows}
                monthExpensesRealizedMap={monthExpensesRealizedMap}
                monthExpensesTotalMap={monthExpensesTotalMap}
                monthIncomeRealizedMap={monthIncomeRealizedMap}
                monthIncomeTotalMap={monthIncomeTotalMap}
                monthInvestmentsDeductionsMap={monthInvestmentsDeductionsMap}
                monthInvestmentsDeductionsRealizedMap={monthInvestmentsDeductionsRealizedMap}
                monthInvestmentsExternalMap={monthInvestmentsExternalMap}
                monthInvestmentsExternalRealizedMap={monthInvestmentsExternalRealizedMap}
                monthInvestmentsRealizedMap={monthInvestmentsRealizedMap}
                monthInvestmentsTotalMap={monthInvestmentsTotalMap}
                monthLoansRealizedMap={monthLoansRealizedMap}
                monthLoansTotalMap={monthLoansTotalMap}
                monthProjectionMode={monthProjectionMode}
                selectedEntityId={selectedEntityId}
                selectedTimelineIds={selectedTimelineIds}
                monthsList={monthsList}
                onAddChecklistItem={onAddChecklistItem}
                onAddEventForDate={onAddEventForDate}
                onDeleteChecklistItem={onDeleteChecklistItem}
                onDeleteEvent={onDeleteEvent}
                onDeletePocket={onDeletePocket}
                onEditEvent={onEditEvent}
                onEditPocket={onEditPocket}
                onLoadMoreFuture={loadMore.future && onLoadMoreFuture ? handleShowMoreFuture : undefined}
                onLoadMorePast={loadMore.past ? onLoadMorePast : undefined}
                onNavigateToTimeline={onNavigateToTimeline}
                onOpenAmortizationModal={onOpenAmortizationModal}
                onOpenCreatePocket={onOpenCreatePocket}
                onOpenEditInstallment={onOpenEditInstallment}
                onOpenMonthClosing={canPrint && !isReadOnly ? setClosingMonth : undefined}
                onOpenWithdrawModal={onOpenWithdrawModal}
                onPayUpToHere={onPayUpToHere}
                onToggleLoanPayment={onToggleLoanPayment}
                onToggleTask={onToggleTask}
                onUpdateEventDirect={onUpdateEventDirect}
                paletteTheme={paletteTheme}
                persons={persons}
                pockets={pockets}
                selectedCategoryFilter={selectedCategoryFilter}
                setMonthProjectionMode={setMonthProjectionMode}
                showEmptyDays={showEmptyDays}
                t={t}
                timeline={timeline}
                timelines={timelines}
                todayDate={todayDate}
              />}
              {groupBy === 'ano' && <TimelineYearView
            monthsList={monthsList}
                activeFinancialTab={activeFinancialTab}
                dateLocale={dateLocale}
                dayComparator={dayComparator}
                effectiveTimelines={effectiveTimelines}
                handleOpenReceipt={handleOpenReceipt}
                onAddEventForDate={onAddEventForDate}
                onDeleteEvent={onDeleteEvent}
                onEditEvent={onEditEvent}
                onLoadMoreFuture={loadMore.future && onLoadMoreFuture ? handleShowMoreFuture : undefined}
                onLoadMorePast={loadMore.past ? onLoadMorePast : undefined}
                onNavigateToTimeline={onNavigateToTimeline}
                onOpenEditInstallment={onOpenEditInstallment}
                onPayUpToHere={onPayUpToHere}
                onToggleLoanPayment={onToggleLoanPayment}
                onToggleTask={onToggleTask}
                onUpdateEventDirect={onUpdateEventDirect}
                showEmptyDays={showEmptyDays}
                t={t}
                timeline={timeline}
                timelines={timelines}
                todayDate={todayDate}
              />}
              {groupBy === 'dia' && <TimelineDayView
                activeFinancialTab={activeFinancialTab}
                dateLocale={dateLocale}
                daysArray={daysArray}
                effectiveTimelines={effectiveTimelines}
                eventsByDate={eventsByDate}
                handleOpenReceipt={handleOpenReceipt}
                onAddEventForDate={onAddEventForDate}
                onDeleteEvent={onDeleteEvent}
                onEditEvent={onEditEvent}
                onLoadMoreFuture={loadMore.future && onLoadMoreFuture ? handleShowMoreFuture : undefined}
                onLoadMorePast={loadMore.past ? onLoadMorePast : undefined}
                onNavigateToTimeline={onNavigateToTimeline}
                onOpenEditInstallment={onOpenEditInstallment}
                onPayUpToHere={onPayUpToHere}
                onToggleLoanPayment={onToggleLoanPayment}
                onToggleTask={onToggleTask}
                onUpdateEventDirect={onUpdateEventDirect}
                showEmptyDays={showEmptyDays}
                t={t}
                timeline={timeline}
                timelines={timelines}
                todayStr={todayStr}
              />}
            </>
          )}
        </div>

        {/* Fallback if no matching events when in normal timeline mode */}
        {selectedStatusFilters.length === 0 && filteredEvents.length === 0 && !showEmptyDays && (
          <div className="empty-timeline-state glass-panel">
            <div className="empty-icon">
              <Calendar size={28} />
            </div>
            <h3>{t('timeline.noEventsFound')}</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '4px' }}>
              {t('timeline.noEventsFoundDesc')}
            </p>
            {!isBalancoView && (
              <button
                className="btn btn-primary btn-sm"
                style={{ marginTop: '16px' }}
                onClick={() => onAddEventForDate?.(todayStr)}
              >
                <Plus size={16} /> {t('timeline.addEventToday')}
              </button>
            )}
          </div>
        )}

        {/* Modal de Impressão do Histórico de Movimentações */}
        {isHistoryOpen && (
          <HistoryPrintModal
            isOpen={isHistoryOpen}
            onClose={() => setIsHistoryOpen(false)}
            buildHtml={handleBuildHistoryHtml}
          />
        )}

        {/* Modal de Impressão / Pré-visualização do Recibo */}
        {closingMonth && (
          <MonthClosingModal
            month={closingMonth}
            onClose={() => setClosingMonth(null)}
            timeboard={activeTimeboard}
            timeline={timeline}
            pockets={pockets}
            persons={persons}
            fromMonth={computeFromMonth}
            currentUser={currentUser}
          />
        )}

        {receiptModalData && receiptModalData.isOpen && (
          <ReceiptModal
            isOpen={receiptModalData.isOpen}
            onClose={() => setReceiptModalData(null)}
            htmlContent={receiptModalData.htmlContent}
            title={receiptModalData.title}
            onPrint={handleReceiptPrint}
            date={receiptModalData.receiptDate}
            onDateChange={receiptModalData.targetEvent ? handleReceiptDateChange : undefined}
            onSaveDate={receiptModalData.targetEvent ? handleSaveReceiptDate : undefined}
            receiptNumber={receiptModalData.receiptNumber}
            canEditReceiptNumber={Boolean(receiptModalData.targetEvent && receiptModalData.canEditReceiptNumber)}
            onSaveReceiptNumber={receiptModalData.targetEvent ? handleSaveReceiptNumber : undefined}
            onSendEmail={isCondoflow && receiptModalData.targetEvent && receiptModalData.targetPerson ? handleReceiptSendEmail : undefined}
            defaultEmail={receiptModalData.targetPerson?.email || ''}
            toolbar={receiptModalData.targetEvent ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {[ReceiptPart.BOTH, ReceiptPart.RECEIPT, ReceiptPart.STUB].map((part) => (
                  <button
                    key={part}
                    type="button"
                    onClick={() => handleReceiptPartsChange(part)}
                    className={`btn btn-sm ${receiptModalData.parts === part ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ padding: '4px 10px', borderRadius: '6px' }}
                  >
                    {t(`receipt.parts.${part}`)}
                  </button>
                ))}
              </div>
            ) : null}
          />
        )}

        {/* Overlay elegante enquanto gera o documento */}
        {isGeneratingReceipt && (
          <div
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'var(--overlay-backdrop)',
              backdropFilter: 'blur(4px)',
              zIndex: 10000,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px'
            }}
          >
            <Loader2 size={36} className="spin" style={{ color: 'var(--primary-light)' }} />
            <div style={{ color: TimelineColor.WHITE, fontSize: '1rem', fontWeight: '700' }}>
              {t(generatingLabelKey)}
            </div>
          </div>
        )}
      </div>
    </div>
    </EventActionsProvider>
  );
}

// Timelines that have no pending tasks stack (it is about tasks)
const TASKLESS_TIMELINE_TYPES = Object.freeze([TimelineType.REMINDER, TimelineType.DIARY]);

export default React.memo(VerticalTimeline);
