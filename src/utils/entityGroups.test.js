import { describe, expect, it } from 'vitest';
import { PersonCategory, PersonType } from '../enums/index.js';
import { groupEntitiesByCategory, movementEntityCategory } from './entityGroups.js';

describe('movementEntityCategory', () => {
  it('follows the stored person', () => {
    expect(movementEntityCategory({}, { obligatorIdentification: 'A1' })).toBe(PersonCategory.UNIT);
    expect(movementEntityCategory({}, { type: PersonType.ORGANIZATION })).toBe(PersonCategory.ENTITY);
    expect(movementEntityCategory({}, { type: PersonType.MEMBER })).toBe(PersonCategory.MEMBER);
  });

  it('uses the movement when the person is not stored', () => {
    expect(movementEntityCategory({ obligatorIdentification: 'A1' })).toBe(PersonCategory.UNIT);
    expect(movementEntityCategory({ obligationPerson: { type: PersonType.MEMBER } })).toBe(PersonCategory.MEMBER);
    expect(movementEntityCategory({ obligationPersonName: 'Water company' })).toBe(PersonCategory.ENTITY);
  });
});

describe('groupEntitiesByCategory', () => {
  it('orders the groups, keeps the order inside them and hides the empty ones', () => {
    const groups = groupEntitiesByCategory([
      { id: 'e1', category: PersonCategory.ENTITY },
      { id: 'u1', category: PersonCategory.UNIT },
      { id: 'u2', category: PersonCategory.UNIT }
    ]);

    expect(groups.map((g) => [g.category, g.entities.map((e) => e.id)])).toEqual([
      [PersonCategory.UNIT, ['u1', 'u2']],
      [PersonCategory.ENTITY, ['e1']]
    ]);
  });
});
