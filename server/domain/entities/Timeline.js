import { TimelineType, isWalletTimelineType, TimelineStatus, EventPeriodicity, isLoanTimelineType, getFixedTimelineColor, getNewTimelineColor } from '../../../shared/enums/index.js';
import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');

/**
 * Aggregate Root: Timeline
 * Represents a timeline track for contractual loans.
 */
export class Timeline {
  constructor({
    id,
    tenantId = null,
    timeboardId = null,
    name,
    type = TimelineType.LOAN,
    color = null,
    description = '',
    isSystemDefault = false,
    canDelete = true,
    startDate = null,
    endDate = null,
    status = TimelineStatus.ACTIVE,
    periodicity = EventPeriodicity.MONTHLY,
    aggregation = null,
    initialValue = 0,
    monthlySalary = 0,
    contractNumber = '',
    totalDebt = 0,
    remainingDebt = 0,
    amortizedCapital = 0,
    installmentAmount = 0,
    totalInstallments = 0,
    dueDay = 1,
    contYear = null,
    contYearOut = null,
    createdAt = new Date().toISOString(),
    updatedAt = new Date().toISOString()
  }) {
    this.id = id;
    this.tenantId = tenantId || 'tenant-igor';
    this.timeboardId = timeboardId;
    this.name = name;
    this.type = type;
    // The color chosen for the timeline colors its header bar
    this.barColor = color || getNewTimelineColor(type);
    // Balance, wallet and savings keep their fixed card palette whatever color was chosen
    this.color = getFixedTimelineColor(type) || color;
    this.description = description;
    this.contYear = contYear !== null && contYear !== undefined ? Number(contYear) : null;
    this.contYearOut = contYearOut !== null && contYearOut !== undefined ? Number(contYearOut) : null;
    this.isSystemDefault = Boolean(isSystemDefault);
    this.canDelete = this.isSystemDefault ? false : (canDelete !== undefined && canDelete !== null ? Boolean(canDelete) : true);
    this.startDate = startDate;
    this.endDate = endDate;
    this.status = status;
    this.periodicity = periodicity || aggregation || EventPeriodicity.MONTHLY;
    this.aggregation = this.periodicity;
    this.initialValue = Number(initialValue) || 0;
    this.monthlySalary = Number(monthlySalary) || 0;
    this.contractNumber = contractNumber;
    this.totalDebt = Number(totalDebt) || 0;
    this.remainingDebt = Number(remainingDebt) || 0;
    this.amortizedCapital = Number(amortizedCapital) || 0;
    this.installmentAmount = Number(installmentAmount) || 0;
    this.totalInstallments = Number(totalInstallments) || 0;
    this.dueDay = Number(dueDay) || 1;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  isLoan() {
    return isLoanTimelineType(this.type);
  }

  isActive() {
    return this.status === TimelineStatus.ACTIVE;
  }

  isUniquePerTimeboard() {
    return isWalletTimelineType(this.type) || this.type === TimelineType.EXPENSE;
  }

  canBeDeleted() {
    return !this.isSystemDefault && this.canDelete;
  }

  static validate(data) {
    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
      throw new Error(t('backend.validation.timelineNameRequired'));
    }
    const validStatuses = Object.values(TimelineStatus);
    if (data.status && !validStatuses.includes(data.status)) {
      throw new Error(t('backend.validation.invalidTimelineStatus', { status: data.status }));
    }
    return true;
  }
}
