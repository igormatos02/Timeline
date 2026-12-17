import { IRepository } from './IRepository.js';

export class IPocketRepository extends IRepository {
  async getByTimelineId(_timelineId) {
    throw new Error('Method getByTimelineId() must be implemented');
  }

  async getByTimeboardId(_timeboardId) {
    throw new Error('Method getByTimeboardId() must be implemented');
  }

  async deleteByTimelineId(_timelineId) {
    throw new Error('Method deleteByTimelineId() must be implemented');
  }
}
