/**
 * Domain Repository Interface (Port)
 */
export class IRepository {
  async getAll(_filterFn = null) {
    throw new Error('Method getAll() must be implemented');
  }

  async getById(_id) {
    throw new Error('Method getById() must be implemented');
  }

  async create(_entity) {
    throw new Error('Method create() must be implemented');
  }

  async update(_id, _updates) {
    throw new Error('Method update() must be implemented');
  }

  async delete(_id) {
    throw new Error('Method delete() must be implemented');
  }
}
