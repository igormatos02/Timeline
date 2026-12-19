import {
  AccountMovementType,
  EventStatus,
  EventType,
  PersonCategory,
  getAccountMovementType,
  isCancelledStatus,
  isPositiveStatus,
  personCategoryOf
} from '../enums/index.js';

const cents = (value) => Math.round(value * 100) / 100;

/**
 * An obligation is owed when it is overdue and not settled, cancelled or deleted: income events and account inflows
 * (not withdrawals, costs or expenses of the account). The rule of the debtors report.
 */
export function isOwedEvent(ev, todayStr) {
  if (!ev || !ev.date || ev.isNotComputed || ev.isDeleted || ev.isVirtual || ev.isSharedNotice) return false;
  if (ev.status === EventStatus.DELETED || isCancelledStatus(ev.status)) return false;
  if (isPositiveStatus(ev.status) || ev.isCompleted) return false;
  return isOwnerInflow(ev) && ev.date < todayStr;
}

// Money an owner brings: income, or a deposit from outside into the account
const isOwnerInflow = (ev) => ev.eventType === EventType.INCOME || Boolean(ev.isIncome)
  || (ev.eventType === EventType.INVESTMENT && getAccountMovementType(ev) === AccountMovementType.INFLOW);

const isPaid = (ev) => !ev.isNotComputed && !ev.isDeleted && !ev.isVirtual && ev.status !== EventStatus.DELETED
  && !isCancelledStatus(ev.status) && (isPositiveStatus(ev.status) || Boolean(ev.isCompleted));

/**
 * What each unit (fração) was charged in a year, month by month by the due date: what is paid and what is owed
 * (overdue, as in the debtors report). Units in the order of their identification; every unit appears, also
 * with nothing in the year. Totals per month and for the year.
 */
export function unitFeesReport(events = [], { persons = [], year, today }) {
  const units = (persons || [])
    .filter((person) => personCategoryOf(person) === PersonCategory.UNIT)
    .map((person) => ({
      id: String(person.id),
      unit: String(person.obligatorIdentification ?? person.obligator_identification ?? '').trim(),
      person,
      months: Array.from({ length: 12 }, () => ({ paid: 0, owed: 0 })),
      paid: 0,
      owed: 0
    }))
    .sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true, sensitivity: 'base' }));
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const prefix = `${year}-`;

  (events || []).forEach((ev) => {
    if (!ev?.date || !ev.date.startsWith(prefix) || !isOwnerInflow(ev)) return;
    const unit = byId.get(String(ev.obligationPersonId || ev.obligation_person_id || ''));
    if (!unit) return;
    const amount = Math.abs(Number(ev.amount || 0));
    const month = unit.months[Number(ev.date.substring(5, 7)) - 1];
    if (isPaid(ev)) {
      month.paid += amount;
      unit.paid += amount;
    } else if (isOwedEvent(ev, today)) {
      month.owed += amount;
      unit.owed += amount;
    }
  });

  units.forEach((unit) => {
    unit.paid = cents(unit.paid);
    unit.owed = cents(unit.owed);
    unit.months.forEach((month) => { month.paid = cents(month.paid); month.owed = cents(month.owed); });
  });
  const months = Array.from({ length: 12 }, (_, index) => ({
    paid: cents(units.reduce((total, unit) => total + unit.months[index].paid, 0)),
    owed: cents(units.reduce((total, unit) => total + unit.months[index].owed, 0))
  }));
  return {
    units,
    months,
    paid: cents(units.reduce((total, unit) => total + unit.paid, 0)),
    owed: cents(units.reduce((total, unit) => total + unit.owed, 0))
  };
}
