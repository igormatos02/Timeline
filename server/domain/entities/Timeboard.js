import { TimeboardType, HeaderDefaultState } from '../../../shared/enums/index.js';
import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');

/**
 * Aggregate Root: Timeboard
 * Represents a workspace dashboard for financial or project tracking.
 */
export class Timeboard {
  constructor({
    id,
    name = '',
    description = '',
    tenantId = null,
    userId = null,
    ownerId = null,
    type = TimeboardType.FINANCIAL,
    tenant = null,
    currency = 'EUR',
    computeFrom = null,
    closedUntil = null,
    compute_from = null,
    printTemplate = null,
    print_template = null,
    headerDefaultState = HeaderDefaultState.COLLAPSED,
    // Condominiums: base monthly fee (a reference) and where fees are received by default
    baseFeeAmount = null,
    feeChannel = null,
    // Condominiums: notify owners of received fees (receipt) and, monthly, of overdue fees
    notifyReceipts = false,
    notifyOverdue = false,
    createdAt = new Date().toISOString(),
    updatedAt = new Date().toISOString()
  }) {
    this.id = id;
    this.name = name;
    this.description = description;
    this.tenantId = tenantId;
    this.userId = userId || ownerId;
    this.ownerId = ownerId || userId;
    this.type = type;
    this.tenant = tenant;
    this.currency = currency;
    this.computeFrom = computeFrom || compute_from || null;
    this.compute_from = this.computeFrom;
    this.closedUntil = closedUntil || null;
    this.printTemplate = printTemplate ?? print_template ?? null;
    this.print_template = this.printTemplate;
    this.headerDefaultState = Object.values(HeaderDefaultState).includes(headerDefaultState) ? headerDefaultState : HeaderDefaultState.COLLAPSED;
    this.baseFeeAmount = baseFeeAmount === null || baseFeeAmount === undefined ? null : Number(baseFeeAmount);
    this.feeChannel = feeChannel || null;
    this.notifyReceipts = Boolean(notifyReceipts);
    this.notifyOverdue = Boolean(notifyOverdue);
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  isFinancial() {
    return this.type === TimeboardType.FINANCIAL;
  }

  static validate(data) {
    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
      throw new Error(t('backend.validation.timeboardNameRequired'));
    }
    return true;
  }
}
