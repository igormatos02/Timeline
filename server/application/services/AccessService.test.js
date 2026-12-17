import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonRole, PersonType } from '../../../shared/enums/index.js';

// Nothing may reach the database: the repositories read the invented data below
const data = { timeboards: [], members: [], persons: [], timelines: [] };
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));
vi.mock('../../infrastructure/database/supabase/SupabaseTimeboardRepository.js', () => ({
  timeboardRepository: { getById: async (id) => data.timeboards.find((b) => b.id === id) || null }
}));
vi.mock('../../infrastructure/database/supabase/SupabaseTimeboardMemberRepository.js', () => ({
  timeboardMemberRepository: { getByUserId: async (userId) => data.members.filter((m) => m.userId === userId) }
}));
vi.mock('../../infrastructure/database/supabase/SupabasePersonRepository.js', () => ({
  personRepository: { getByUserId: async (userId) => data.persons.filter((p) => p.userId === userId) }
}));
vi.mock('../../infrastructure/database/supabase/SupabaseTimelineRepository.js', () => ({
  timelineRepository: { getById: async (id) => data.timelines.find((t) => t.id === id) || null }
}));
const { AccessService } = await import('./AccessService.js');

const service = new AccessService();

beforeEach(() => {
  data.timeboards = [{ id: 'b1', ownerId: 'owner' }, { id: 'b2', ownerId: 'other' }];
  data.members = [];
  data.persons = [];
  data.timelines = [{ id: 't1', timeboardId: 'b1' }, { id: 't0' }];
});

describe('getTimeboardAccess', () => {
  it('makes the owner admin', async () => {
    expect(await service.getTimeboardAccess('owner', 'b1')).toEqual({ role: PersonRole.ADMIN, personId: null, obligatorIdentification: null });
  });

  it('gives no access to someone who is not a member, or to a missing timeboard', async () => {
    data.persons = [{ id: 'p1', userId: 'u1', timeboardId: 'b1', role: PersonRole.ADMIN }];
    expect(await service.getTimeboardAccess('u1', 'b1')).toBeNull();
    expect(await service.getTimeboardAccess('owner', 'missing')).toBeNull();
    expect(await service.getTimeboardAccess(null, 'b1')).toBeNull();
  });

  it('makes a member without a person a contributor', async () => {
    data.members = [{ userId: 'u1', timeboardId: 'b1' }];
    expect(await service.getTimeboardAccess('u1', 'b1')).toEqual({ role: PersonRole.CONTRIBUTOR, personId: null, obligatorIdentification: null });
  });

  it('never uses a membership or person of another timeboard', async () => {
    data.members = [{ userId: 'u1', timeboardId: 'b2' }];
    data.persons = [{ id: 'p1', userId: 'u1', timeboardId: 'b2', role: PersonRole.ADMIN }];
    expect(await service.getTimeboardAccess('u1', 'b1')).toBeNull();
  });

  it('takes the highest role and keeps the unit as the person', async () => {
    data.members = [{ userId: 'u1', timeboardId: 'b1' }];
    data.persons = [
      { id: 'unit', userId: 'u1', timeboardId: 'b1', role: PersonRole.INDIVIDUAL, obligatorIdentification: '2D' },
      { id: 'admin', userId: 'u1', timeboardId: 'b1', role: PersonRole.ADMIN, type: PersonType.MEMBER }
    ];
    expect(await service.getTimeboardAccess('u1', 'b1')).toEqual({ role: PersonRole.ADMIN, personId: 'unit', obligatorIdentification: '2D' });
  });

  it('keeps an individual unit owner individual', async () => {
    data.members = [{ userId: 'u1', timeboardId: 'b1' }];
    data.persons = [{ id: 'unit', userId: 'u1', timeboardId: 'b1', role: PersonRole.INDIVIDUAL, obligatorIdentification: '1A' }];
    expect((await service.getTimeboardAccess('u1', 'b1')).role).toBe(PersonRole.INDIVIDUAL);
  });
});

describe('resolveTimeboardId', () => {
  it('prefers the timeboard id, then the timeboard of the timeline', async () => {
    expect(await service.resolveTimeboardId({ timeboardId: 9, timelineId: 't1' })).toBe('9');
    expect(await service.resolveTimeboardId({ timelineId: 't1' })).toBe('b1');
    expect(await service.resolveTimeboardId({ timelineId: 't0' })).toBeNull();
    expect(await service.resolveTimeboardId({})).toBeNull();
  });
});
