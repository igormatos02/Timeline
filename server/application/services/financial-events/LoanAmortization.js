import { eventRepository } from '../../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { loanContractRepository } from '../../../infrastructure/database/supabase/SupabaseLoanContractRepository.js';
import { timelineRepository } from '../../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { EventType, EventStatus, AmortizationStrategy, isCancelledStatus } from '../../../../shared/enums/index.js';
import { t } from './eventServiceHelpers.js';

/**
 * Part of FinancialEventService. Loan amortizations (shorter term or lower installment), their rollback, and
 * paying installments up to a date. Its methods join that class.
 */
export class LoanAmortization {
  async processLoanAmortization(amortEvent) {
    const amortVal = Number(amortEvent.amount || amortEvent.amortizationAmount || 0);
    if (isNaN(amortVal) || amortVal <= 0) return;

    const loanTimelineId = amortEvent.timelineId || amortEvent.timelineOriginId;
    if (!loanTimelineId) return;

    const amortDate = amortEvent.date;
    const strategy = amortEvent.strategy || amortEvent.amortizationStrategy || AmortizationStrategy.REDUCE_TERM;

    const allEvents = await eventRepository.getAll({ timelineId: loanTimelineId });
    const loanInstallments = allEvents.filter(
      (ev) =>
        (ev.timelineId === loanTimelineId || ev.timelineOriginId === loanTimelineId) &&
        !ev.isAmortizationEvent?.() &&
        ev.eventType !== EventType.AMORTIZATION &&
        !ev.isAmortization
    );
    if (loanInstallments.length === 0) return;

    const now = new Date().toISOString();

    function extractInstallmentPrincipal(inst) {
      // Use canonical field names; fall back to legacy names for backward compat
      const cap = inst.installmentCapital ?? inst.principalAmount;
      if (cap != null && !isNaN(Number(cap))) return Math.max(0, Number(cap));
      const total = Number(inst.installmentAmount || inst.amount || 0);
      const interest = Number(inst.installmentInterest ?? inst.interestPortion ?? inst.interestAmount ?? 0);
      if (interest > 0 && interest < total) return Math.round((total - interest) * 100) / 100;
      return Math.round(total * 0.82 * 100) / 100;
    }

    if (strategy === AmortizationStrategy.REDUCE_TERM) {
      await this._recalculateForReduceTerm(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal);
    } else {
      await this._recalculateForReduceInstallment(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal);
    }
  }

  async _recalculateForReduceTerm(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal) {
    const futureUnpaid = loanInstallments
      .filter((ev) => ev.status !== EventStatus.PAID && ev.status !== EventStatus.COMPLETED && !ev.isCompleted && ev.status !== EventStatus.ABATED && ev.status !== EventStatus.AMORTIZED && ev.date >= amortDate)
      .sort((a, b) => (a.date > b.date ? 1 : -1));

    let remainingToDeduct = amortVal;
    const updates = [];

    for (let i = futureUnpaid.length - 1; i >= 0; i--) {
      if (remainingToDeduct <= 0) break;
      const inst = futureUnpaid[i];
      const instPrincipal = extractInstallmentPrincipal(inst);

      if (remainingToDeduct >= instPrincipal) {
        updates.push({
          id: inst.id,
          data: {
            status: EventStatus.ABATED,
            isCompleted: true,
            installmentAmount: 0,
            installmentCapital: 0,
            installmentInterest: 0,
            installmentFee: 0,
            labels: Array.from(new Set([...(inst.labels || []), t('backend.event.abated')])),
            updatedAt: now
          }
        });
        remainingToDeduct -= instPrincipal;
      } else {
        const newPrincipal = Math.max(0, Math.round((instPrincipal - remainingToDeduct) * 100) / 100);
        const interestPortion = Number(inst.installmentInterest ?? inst.interestPortion ?? inst.interestAmount ?? 0);
        const fee = Number(inst.installmentFee ?? inst.taxAmount ?? 0);
        updates.push({
          id: inst.id,
          data: {
            installmentAmount: Math.round((newPrincipal + interestPortion + fee) * 100) / 100,
            installmentCapital: newPrincipal,
            labels: Array.from(new Set([...(inst.labels || []), t('backend.event.partiallyAbated')])),
            updatedAt: now
          }
        });
        remainingToDeduct = 0;
      }
    }

    for (let i = 0; i < updates.length; i += 15) {
      const chunk = updates.slice(i, i + 15);
      await Promise.all(chunk.map((u) => eventRepository.update(u.id, u.data)));
    }
  }

  async _recalculateForReduceInstallment(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal) {
    const amortDateStr = (amortDate || '').substring(0, 10);
    const futureInstallments = loanInstallments.filter(
      (ev) => !isCancelledStatus(ev.status) && (ev.date || '').substring(0, 10) >= amortDateStr
    );
    if (futureInstallments.length > 0) {
      let currentRemainingDebt = futureInstallments.reduce((acc, ev) => acc + extractInstallmentPrincipal(ev), 0);
      if (currentRemainingDebt <= 0) return;

      const firstEv = futureInstallments[0];
      const originalInstallment = Number(firstEv.installmentAmount || firstEv.amount || 0);
      const newFuturePrincipal = Math.max(0, currentRemainingDebt - amortVal);
      const reductionRatio = currentRemainingDebt > 0 ? newFuturePrincipal / currentRemainingDebt : 0;

      const updates = futureInstallments.map((ev) => {
        const origCap = Number(ev.installmentCapital ?? ev.principalAmount ?? Math.round((ev.installmentAmount || ev.amount || originalInstallment) * 0.82 * 100) / 100);
        const origJur = Number(ev.installmentInterest ?? ev.interestPortion ?? ev.interestAmount ?? Math.round((ev.installmentAmount || ev.amount || originalInstallment) * 0.18 * 100) / 100);
        const origFee = Number(ev.installmentFee ?? ev.taxAmount ?? 0);
        const newCap = Math.round(origCap * reductionRatio * 100) / 100;
        const newJur = Math.round(origJur * reductionRatio * 100) / 100;
        const newFee = Math.round(origFee * (reductionRatio === 0 ? 0 : 1) * 100) / 100;
        const newTotal = Math.round((newCap + newJur + newFee) * 100) / 100;
        const isFullyAmortized = reductionRatio === 0 || (newCap === 0 && newJur === 0 && newTotal === 0);

        const labels = Array.from(new Set([
          ...(ev.labels || []),
          isFullyAmortized ? t('backend.event.abated') : t('backend.event.partiallyAbated')
        ]));

        return {
          id: ev.id,
          data: {
            installmentAmount: newTotal,
            installmentCapital: newCap,
            installmentInterest: newJur,
            installmentFee: newFee,
            status: isFullyAmortized ? EventStatus.ABATED : ev.status,
            isCompleted: isFullyAmortized ? true : Boolean(ev.isCompleted),
            labels,
            updatedAt: now
          }
        };
      });

      for (let i = 0; i < updates.length; i += 15) {
        const chunk = updates.slice(i, i + 15);
        await Promise.all(chunk.map((u) => eventRepository.update(u.id, u.data)));
      }
    }
  }

  async rollbackLoanAmortization(amortEvent) {
    const loanTimelineId = amortEvent?.timelineId || amortEvent?.timelineOriginId;
    if (!loanTimelineId) return;

    const allEvents = await eventRepository.getAll({ timelineId: loanTimelineId });
    const now = new Date().toISOString();

    const loanInstallments = allEvents.filter(
      (ev) =>
        (ev.timelineId === loanTimelineId || ev.timelineOriginId === loanTimelineId) &&
        !ev.isAmortizationEvent?.() &&
        ev.eventType !== EventType.AMORTIZATION &&
        !ev.isAmortization &&
        ev.status !== EventStatus.PAID &&
        ev.status !== EventStatus.COMPLETED &&
        !ev.isCompleted
    );

    const updates = loanInstallments.map((ev) => {
      const filteredLabels = (ev.labels || []).filter((l) => l !== t('backend.event.abated') && l !== t('backend.event.partiallyAbated') && l !== 'Abatida' && l !== 'Abatida Parcial');
      return {
        id: ev.id,
        data: {
          status: EventStatus.PENDING,
          isAbatida: false,
          isCompleted: false,
          labels: filteredLabels,
          updatedAt: now
        }
      };
    });

    for (let i = 0; i < updates.length; i += 15) {
      const chunk = updates.slice(i, i + 15);
      await Promise.all(chunk.map((u) => eventRepository.update(u.id, u.data)));
    }

    try {
      if (loanTimelineId) {
        const loan = await loanContractRepository.getById(loanTimelineId);
        const amortVal = Number(amortEvent.amount || amortEvent.amortizationAmount || 0);
        if (loan) {
          const changes = loan.rollbackAmortization ? loan.rollbackAmortization(amortVal) : {
            remainingDebt: Math.round(((Number(loan.remainingDebt || loan.totalDebt)) + amortVal) * 100) / 100,
            amortizedCapital: Math.max(0, Math.round(((Number(loan.amortizedCapital) || 0) - amortVal) * 100) / 100)
          };
          await loanContractRepository.update(loan.id, changes);
        }
        const tl = await timelineRepository.getById(loanTimelineId);
        if (tl) {
          await timelineRepository.update(tl.id, {
            remainingDebt: Math.round(((Number(tl.remainingDebt || tl.totalDebt)) + amortVal) * 100) / 100,
            amortizedCapital: Math.max(0, Math.round(((Number(tl.amortizedCapital) || 0) - amortVal) * 100) / 100)
          });
        }
      }
    } catch (e) {
      console.error('Error rolling back loan remaining debt:', e);
    }
  }

  async payUpTo({ timelineId, date, installmentNumber, status = EventStatus.PAID }) {
    if (!timelineId) {
      throw new Error('timelineId is required');
    }
    return eventRepository.payUpTo({ timelineId, date, installmentNumber, status });
  }
}
