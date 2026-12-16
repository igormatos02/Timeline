import { closedMonthService } from './ClosedMonthService.js';
import { pocketRepository } from '../../infrastructure/database/supabase/SupabasePocketRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { eventRepository as financialEventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { Pocket } from '../../domain/entities/Pocket.js';
import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');

export class PocketService {
  async getAllPockets(query = {}) {
    const { timeboardId, timelineId } = query;

    if (timelineId) {
      return pocketRepository.getByTimelineId(timelineId);
    } else if (timeboardId) {
      return pocketRepository.getByTimeboardId(timeboardId);
    }
    return pocketRepository.getAll();
  }

  async _timeboardOf(pocket) {
    if (!pocket) return null;
    return pocket.timeboardId || pocket.timeboard_id || (await timelineRepository.getById(pocket.timelineId || pocket.timeline_id))?.timeboardId || null;
  }

  async getPocketById(id) {
    return pocketRepository.getById(id);
  }

  async createPocket(data) {
    Pocket.validate(data);

    let timeboardId = data.timeboardId || data.timeboard_id;
    const timelineId = data.timelineId || data.timeline_id;

    if (!timeboardId && timelineId) {
      try {
        const tl = await timelineRepository.getById(timelineId);
        if (tl) timeboardId = tl.timeboardId || tl.timeboard_id;
      } catch (e) {
        console.warn('Could not resolve timeboardId from timeline in createPocket:', e.message);
      }
    }

    if (Number(data.initialValue ?? data.initial_value ?? 0) !== 0) await closedMonthService.assertNoClosedMonths(timeboardId);

    // Target is optional: a pocket without target is stored with target_value 0
    const rawHasTarget = data.hasTarget !== undefined ? data.hasTarget : data.has_target;
    const hasTarget = rawHasTarget === undefined || rawHasTarget === null ? true : Boolean(rawHasTarget);
    const payload = {
      name: String(data.name).trim(),
      initialValue: Number(data.initialValue !== undefined ? data.initialValue : (data.initial_value !== undefined ? data.initial_value : 0)),
      hasTarget,
      targetValue: hasTarget ? Number(data.targetValue !== undefined ? data.targetValue : (data.target_value !== undefined ? data.target_value : 0)) : 0,
      timelineId,
      timeboardId,
      dateCreated: data.dateCreated || data.date_created || new Date().toISOString(),
      dateClosed: data.dateClosed !== undefined ? data.dateClosed : (data.date_closed !== undefined ? data.date_closed : null)
    };

    return pocketRepository.create(payload);
  }

  async updatePocket(id, updates) {
    const existing = await pocketRepository.getById(id);
    if (!existing) {
      throw new Error(t('backend.validation.pocketNotFound'));
    }

    const payload = { ...updates };
    if (payload.name !== undefined) {
      payload.name = String(payload.name).trim();
      if (!payload.name) {
        throw new Error(t('backend.validation.pocketNameRequired'));
      }
    }
    if (payload.initialValue !== undefined) payload.initialValue = Number(payload.initialValue) || 0;
    if (payload.initial_value !== undefined) payload.initial_value = Number(payload.initial_value) || 0;
    if (payload.targetValue !== undefined) payload.targetValue = Number(payload.targetValue) || 0;
    if (payload.target_value !== undefined) payload.target_value = Number(payload.target_value) || 0;
    const rawHasTarget = payload.hasTarget !== undefined ? payload.hasTarget : payload.has_target;
    if (rawHasTarget !== undefined) {
      payload.hasTarget = Boolean(rawHasTarget);
      delete payload.has_target;
      if (!payload.hasTarget) {
        payload.targetValue = 0;
        delete payload.target_value;
      }
    }
    if (payload.dateClosed !== undefined) payload.dateClosed = payload.dateClosed;
    else if (payload.date_closed !== undefined) payload.date_closed = payload.date_closed;

    const initialValue = payload.initialValue ?? payload.initial_value;
    if (initialValue !== undefined) {
      const pocket = await pocketRepository.getById(id);
      if (Number(initialValue || 0) !== Number(pocket?.initialValue ?? pocket?.initial_value ?? 0)) await closedMonthService.assertNoClosedMonths(await this._timeboardOf(pocket));
    }
    return pocketRepository.update(id, payload);
  }

  async deletePocket(id) {
    if (!id) return false;
    await closedMonthService.assertNoClosedMonths(await this._timeboardOf(await pocketRepository.getById(id)));
    await financialEventRepository.deleteByPocketId(id);
    return pocketRepository.delete(id);
  }
}

export const pocketService = new PocketService();
