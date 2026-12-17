import { IRepository } from './IRepository.js';

export class IDiaryRepository extends IRepository {
  async getByTimelineId(_timelineId) {
    throw new Error('Method getByTimelineId() must be implemented');
  }

  async getByTimeboardId(_timeboardId) {
    throw new Error('Method getByTimeboardId() must be implemented');
  }

  async getByTimelineAndDate(_timelineId, _date) {
    throw new Error('Method getByTimelineAndDate() must be implemented');
  }

  async deleteByTimelineId(_timelineId) {
    throw new Error('Method deleteByTimelineId() must be implemented');
  }
}
