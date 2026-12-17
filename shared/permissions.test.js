import { describe, expect, it } from 'vitest';
import { Capability, can } from './permissions.js';
import { PersonRole } from './enums/index.js';

const capabilitiesOf = (role) => Object.values(Capability).filter((capability) => can(role, capability));

describe('can', () => {
  it('lets the admin do everything', () => {
    expect(capabilitiesOf(PersonRole.ADMIN)).toEqual(Object.values(Capability));
  });

  it('lets a contributor operate payments but never change or delete', () => {
    expect(capabilitiesOf(PersonRole.CONTRIBUTOR)).toEqual([Capability.VIEW, Capability.PRINT, Capability.CHANGE_STATUS, Capability.NOTE]);
    expect(can(PersonRole.CONTRIBUTOR, Capability.EDIT)).toBe(false);
    expect(can(PersonRole.CONTRIBUTOR, Capability.MANAGE)).toBe(false);
    expect(can(PersonRole.CONTRIBUTOR, Capability.OVERRIDE)).toBe(false);
  });

  it('lets an individual only view', () => {
    expect(capabilitiesOf(PersonRole.INDIVIDUAL)).toEqual([Capability.VIEW]);
  });

  it('gives nothing to unknown or missing roles', () => {
    for (const role of [null, undefined, '', 'owner', 'ADMIN']) expect(capabilitiesOf(role)).toEqual([]);
  });

  it('refuses capabilities that do not exist', () => {
    expect(can(PersonRole.ADMIN, 'delete_everything')).toBe(false);
  });
});
