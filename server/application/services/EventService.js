import { recordedMovementService } from './RecordedMovementService.js';
import { financialEventService } from './FinancialEventService.js';
import { ledgerService } from './LedgerService.js';
import { closedMonthService } from './ClosedMonthService.js';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { TimeboardType } from '../../../shared/enums/index.js';

// Runs a change of the movements and answers once the ledger has it: the balances read next come from there
const withLedger = async (change) => {
  const result = await change();
  await ledgerService.settle();
  return result;
};

export class EventService {
  async getServiceForTimeboard(timeboardId) {
    if (!timeboardId) return financialEventService;
    try {
      const tb = await timeboardRepository.getById(timeboardId);
      if (tb && tb.type && tb.type !== TimeboardType.FINANCIAL) {
        // Placeholder for non-financial event services in the future
        return financialEventService;
      }
    } catch (e) {
      console.warn('Error resolving timeboard type, falling back to financialEventService:', e.message);
    }
    return financialEventService;
  }

  async getAllEvents(filter = {}) {
    const service = await this.getServiceForTimeboard(filter.timeboardId);
    return service.getAllEvents(filter);
  }

  async getEventById(id) {
    return financialEventService.getEventById(id);
  }

  async createEvent(eventData) {
    const service = await this.getServiceForTimeboard(eventData.timeboardId);
    await closedMonthService.assertCreate(eventData);
    return withLedger(() => service.createEvent(eventData));
  }

  async updateEvent(id, updates, context = {}) {
    const service = await this.getServiceForTimeboard(updates.timeboardId);
    await closedMonthService.assertUpdate(id, updates);
    return withLedger(() => service.updateEvent(id, updates, context));
  }

  async toggleEventPayment(id, explicitStatus = null, actor = null) {
    const receiptDate = await closedMonthService.paymentDay(id, { status: explicitStatus });
    return withLedger(() => financialEventService.toggleEventPayment(id, explicitStatus, actor, { receiptDate }));
  }

  async setEventStatus(id, options = {}) {
    const receiptDate = await closedMonthService.paymentDay(id, options);
    return withLedger(() => financialEventService.setEventStatus(id, { ...options, receiptDate }));
  }

  async addEventNote(id, options = {}) {
    return financialEventService.addEventNote(id, options);
  }

  async deleteEventNote(noteId) {
    return financialEventService.deleteEventNote(noteId);
  }

  async deleteEvent(id, options = {}) {
    await closedMonthService.assertDelete(id, options);
    return withLedger(() => financialEventService.deleteEvent(id, options));
  }

  async correctEvent(id, options = {}) {
    await closedMonthService.assertCorrect(id, options);
    return withLedger(() => recordedMovementService.correct(id, options));
  }

  async deletionImpact(id, options = {}) {
    return recordedMovementService.deletionImpact(id, options);
  }

  async payUpTo(payload) {
    await closedMonthService.assertPayUpTo(payload);
    return withLedger(() => financialEventService.payUpTo(payload));
  }
}

export const eventService = new EventService();
