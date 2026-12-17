import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PersonRole } from '../../../../shared/enums/index.js';

// The access rules come from AccessService (tested on its own): here it is replaced by invented answers
const accessService = { getTimeboardAccess: vi.fn(), resolveTimeboardId: vi.fn(), resolveResourceTimeboardId: vi.fn() };
vi.mock('../../../application/services/AccessService.js', () => ({ accessService }));
const { checkAccess, resourceAccessParam, timeboardAccessFromRequest } = await import('./timeboardAccess.js');

const response = () => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  return res;
};
const call = async (handler, req, ...args) => {
  const res = response();
  const next = vi.fn();
  await handler({ user: { id: 'u1' }, query: {}, body: {}, method: 'GET', ...req }, res, next, ...args);
  return { res, next };
};

beforeEach(() => {
  Object.values(accessService).forEach((fn) => fn.mockReset());
});

describe('checkAccess', () => {
  it('refuses users without access to the timeboard', async () => {
    accessService.getTimeboardAccess.mockResolvedValue(null);
    const { res, next } = await call(checkAccess, {}, 'b1');
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('lets an individual read but never write', async () => {
    accessService.getTimeboardAccess.mockResolvedValue({ role: PersonRole.INDIVIDUAL });
    expect((await call(checkAccess, { method: 'GET' }, 'b1')).next).toHaveBeenCalledOnce();
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const { res, next } = await call(checkAccess, { method }, 'b1');
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    }
  });

  it('keeps the timeboard and the access on the request', async () => {
    const access = { role: PersonRole.CONTRIBUTOR, personId: 'p1' };
    accessService.getTimeboardAccess.mockResolvedValue(access);
    const req = { user: { id: 'u1' }, method: 'POST' };
    const next = vi.fn();
    await checkAccess(req, response(), next, 7);
    expect(next).toHaveBeenCalledOnce();
    expect(req).toMatchObject({ timeboardId: '7', timeboardAccess: access });
  });

  it('answers 500 and does not continue when the check fails', async () => {
    accessService.getTimeboardAccess.mockRejectedValue(new Error('down'));
    const { res, next } = await call(checkAccess, {}, 'b1');
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
  });
});

describe('timeboardAccessFromRequest', () => {
  it('only needs authentication when the request names no timeboard', async () => {
    accessService.resolveTimeboardId.mockResolvedValue(null);
    expect((await call(timeboardAccessFromRequest, {})).next).toHaveBeenCalledOnce();
    expect(accessService.getTimeboardAccess).not.toHaveBeenCalled();
  });

  it('checks the timeboard of the timeline sent in the body', async () => {
    accessService.resolveTimeboardId.mockResolvedValue('b1');
    accessService.getTimeboardAccess.mockResolvedValue(null);
    const { res } = await call(timeboardAccessFromRequest, { method: 'POST', body: { timelineId: 't1' } });
    expect(accessService.resolveTimeboardId).toHaveBeenCalledWith({ timeboardId: null, timelineId: 't1' });
    expect(accessService.getTimeboardAccess).toHaveBeenCalledWith('u1', 'b1');
    expect(res.status).toHaveBeenCalledWith(403);
  });
});

describe('resourceAccessParam', () => {
  it('checks the timeboard the resource belongs to', async () => {
    accessService.resolveResourceTimeboardId.mockResolvedValue('b2');
    accessService.getTimeboardAccess.mockResolvedValue(null);
    const { res } = await call(resourceAccessParam('event'), {}, 'e1');
    expect(accessService.getTimeboardAccess).toHaveBeenCalledWith('u1', 'b2');
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('answers 404 for an unknown resource without a checked timeboard', async () => {
    accessService.resolveResourceTimeboardId.mockResolvedValue(null);
    const { res, next } = await call(resourceAccessParam('event'), {}, 'nope');
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('continues for an unknown resource when the timeboard was already checked', async () => {
    accessService.resolveResourceTimeboardId.mockResolvedValue(null);
    expect((await call(resourceAccessParam('event'), { timeboardAccess: { role: PersonRole.ADMIN } }, 'new')).next).toHaveBeenCalledOnce();
  });
});
