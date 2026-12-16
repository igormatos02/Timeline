import { PersonCategory, personCategoryOf } from '../enums/index.js';

// Order and label of the groups in the entity filter
const GROUPS = Object.freeze([
  { category: PersonCategory.UNIT, labelKey: 'people.tabs.units' },
  { category: PersonCategory.ENTITY, labelKey: 'people.tabs.entities' },
  { category: PersonCategory.MEMBER, labelKey: 'people.tabs.members' }
]);

/** Category of who a movement refers to: the stored person when known, otherwise what the movement itself says. */
export function movementEntityCategory(event, person = null) {
  if (person) return personCategoryOf(person);
  const embedded = event?.obligationPerson || event?.obligation_person || {};
  return personCategoryOf({
    ...embedded,
    obligatorIdentification: embedded.obligatorIdentification ?? embedded.obligator_identification
      ?? event?.obligatorIdentification ?? event?.obligator_identification
  });
}

/** Splits the entities ({ category }) into units, entities and members, keeping their order; no empty groups. */
export function groupEntitiesByCategory(entities = []) {
  return GROUPS
    .map((group) => ({ ...group, entities: entities.filter((ent) => ent.category === group.category) }))
    .filter((group) => group.entities.length > 0);
}
