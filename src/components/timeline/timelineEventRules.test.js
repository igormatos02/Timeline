import { describe, expect, it } from 'vitest';
import { EventType, PersonType, TimelineType } from '../../enums/index.js';
import { collectTimelineEntities, eventBelongsToTimeline, eventMatchesEntity, isFloatingTask } from './timelineEventRules.js';

const persons = [
  { id: 'p1', name: 'Ana Silva', obligatorIdentification: '2D' },
  { id: 'p2', name: 'Bruno Costa', type: PersonType.ORGANIZATION }
];

describe('eventMatchesEntity', () => {
  it('matches by id, name or identification', () => {
    expect(eventMatchesEntity({ obligationPersonId: 'P1' }, 'p1', persons)).toBe(true);
    expect(eventMatchesEntity({ obligationPersonName: 'Ana Silva' }, 'ana silva', persons)).toBe(true);
    expect(eventMatchesEntity({ obligatorIdentification: '2d' }, '2D', persons)).toBe(true);
  });

  it('matches through the timeboard persons', () => {
    expect(eventMatchesEntity({ obligationPersonName: 'Ana Silva' }, 'p1', persons)).toBe(true);
    expect(eventMatchesEntity({ obligationPersonId: 'p1' }, '2D', persons)).toBe(true);
  });

  // The individual view filters each user to their own entity: other people's movements must not match
  it('does not match another entity', () => {
    expect(eventMatchesEntity({ obligationPersonId: 'p2', obligationPersonName: 'Bruno Costa' }, 'p1', persons)).toBe(false);
    expect(eventMatchesEntity({}, 'p1', persons)).toBe(false);
    expect(eventMatchesEntity(null, 'p1', persons)).toBe(false);
  });

  it('lets shared notices and the unfiltered view through', () => {
    expect(eventMatchesEntity({ isSharedNotice: true }, 'p1', persons)).toBe(true);
    expect(eventMatchesEntity({ obligationPersonId: 'p2' }, null, persons)).toBe(true);
  });
});

describe('eventBelongsToTimeline', () => {
  it('takes the events of the timeline itself', () => {
    expect(eventBelongsToTimeline({ timelineId: 'w1' }, 'w1', TimelineType.WALLET)).toBe(true);
    expect(eventBelongsToTimeline({ timelineOriginId: 'w1' }, 'w1', TimelineType.WALLET)).toBe(true);
    expect(eventBelongsToTimeline({ timelineId: 'w2' }, 'w1', TimelineType.WALLET)).toBe(false);
    expect(eventBelongsToTimeline({ timelineId: 'w1', isDeleted: true }, 'w1', TimelineType.WALLET)).toBe(false);
  });

  it('takes every financial movement in the balance, never references or tasks', () => {
    expect(eventBelongsToTimeline({ timelineId: 'w1', eventType: EventType.EXPENSE }, 'bal', TimelineType.BALANCE)).toBe(true);
    expect(eventBelongsToTimeline({ timelineId: 'w1', isReference: true }, 'bal', TimelineType.BALANCE)).toBe(false);
    expect(eventBelongsToTimeline({ timelineId: 't1', eventType: EventType.TODO }, 'bal', TimelineType.BALANCE)).toBe(false);
  });

  it('leaves the transfers between pockets to the account, out of the balance', () => {
    const transfer = { timelineId: 'acc', eventType: EventType.POCKET_TRANSFER, targetPocketId: 'p1' };
    expect(eventBelongsToTimeline(transfer, 'bal', TimelineType.BALANCE)).toBe(false);
    expect(eventBelongsToTimeline(transfer, 'acc', TimelineType.INVESTMENT)).toBe(true);
  });
});

describe('isFloatingTask', () => {
  it('is an open task without a date', () => {
    expect(isFloatingTask({ eventType: EventType.TODO, isCompleted: false })).toBe(true);
    expect(isFloatingTask({ eventType: EventType.TODO, isCompleted: false, date: '2026-12-01' })).toBe(false);
    expect(isFloatingTask({ eventType: EventType.TODO, isCompleted: true })).toBe(false);
    expect(isFloatingTask({ eventType: EventType.EXPENSE, isCompleted: false })).toBe(false);
  });
});

describe('collectTimelineEntities', () => {
  it('lists each entity once, by name, with the data of the timeboard persons', () => {
    const events = [
      { timelineId: 'w1', obligationPersonId: 'p2' },
      { timelineId: 'w1', obligationPersonId: 'p1' },
      { timelineId: 'w1', obligationPersonId: 'p1' },
      { timelineId: 'w1', obligationPersonName: 'Carla' },
      { timelineId: 'other', obligationPersonId: 'p9' }
    ];
    const entities = collectTimelineEntities(events, (ev) => ev.timelineId === 'w1', persons);
    expect(entities.map((entity) => [entity.id, entity.name, entity.identification])).toEqual([
      ['p1', 'Ana Silva', '2D'],
      ['p2', 'Bruno Costa', ''],
      ['Carla', 'Carla', '']
    ]);
    expect(entities[1].type).toBe(PersonType.ORGANIZATION);
  });
});
