import { describe, expect, it, vi } from 'vitest';
import { actorOf, requireCapability } from './requireCapability.js';
import { Capability } from '../../../../shared/permissions.js';
import { PersonRole } from '../../../../shared/enums/index.js';

const response = () => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  return res;
};
const run = (capability, req) => {
  const res = response();
  const next = vi.fn();
  requireCapability(capability)(req, res, next);
  return { res, next };
};

describe('requireCapability', () => {
  it('lets through requests that target no timeboard', () => {
    expect(run(Capability.EDIT, {}).next).toHaveBeenCalledOnce();
  });

  it('lets through a role that has the capability', () => {
    expect(run(Capability.EDIT, { timeboardAccess: { role: PersonRole.ADMIN } }).next).toHaveBeenCalledOnce();
    expect(run(Capability.CHANGE_STATUS, { timeboardAccess: { role: PersonRole.CONTRIBUTOR } }).next).toHaveBeenCalledOnce();
  });

  it('refuses with 403 a role without the capability', () => {
    for (const [role, capability] of [[PersonRole.CONTRIBUTOR, Capability.EDIT], [PersonRole.INDIVIDUAL, Capability.CHANGE_STATUS], [null, Capability.VIEW]]) {
      const { res, next } = run(capability, { timeboardAccess: { role } });
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json.mock.calls[0][0].code).toBe('NO_PERMISSION');
    }
  });
});

describe('actorOf', () => {
  it('takes the user and the role of the request', () => {
    expect(actorOf({ user: { id: 'u1' }, timeboardAccess: { role: PersonRole.ADMIN } })).toEqual({ userId: 'u1', role: PersonRole.ADMIN });
    expect(actorOf({})).toEqual({ userId: null, role: null });
  });
});
