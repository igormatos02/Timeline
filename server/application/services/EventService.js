import { recordedMovementService } from './RecordedMovementService.js';
import { financialEventService } from './FinancialEventService.js';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { TimeboardType } from '../../../shared/enums/index.js';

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
    return service.createEvent(eventData);
  }

  async updateEvent(id, updates, context = {}) {
    const service = await this.getServiceForTimeboard(updates.timeboardId);
    return service.updateEvent(id, updates, context);
  }

  async toggleEventPayment(id, explicitStatus = null, actor = null) {
    return financialEventService.toggleEventPayment(id, explicitStatus, actor);
  }

  async setEventStatus(id, options = {}) {
    return financialEventService.setEventStatus(id, options);
  }

  async addEventNote(id, options = {}) {
    return financialEventService.addEventNote(id, options);
  }

  async deleteEventNote(noteId) {
    return financialEventService.deleteEventNote(noteId);
  }

  async deleteEvent(id, options = {}) {
    return financialEventService.deleteEvent(id, options);
  }

  async correctEvent(id, options = {}) {
    return recordedMovementService.correct(id, options);
  }

  async deletionImpact(id, options = {}) {
    return recordedMovementService.deletionImpact(id, options);
  }

  async payUpTo(payload) {
    return financialEventService.payUpTo(payload);
  }
}

export const eventService = new EventService();
