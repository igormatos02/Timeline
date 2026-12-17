import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../enums/index.js';
import { createT } from '../../shared/i18n/index.js';
import { boardClosingHtml, computeBoardClosing } from './boardClosing.js';

const timelines = [{ id: 'w', type: TimelineType.WALLET, name: 'Caixa' }];
// As the API returns them
const persons = [{ id: 'p1', personName: 'Ana Demo' }, { id: 'p2', personName: 'Rui Demo' }, { id: 'p3', personName: 'Eva Demo' }];
const event = (id, date, eventType, status, obligationPersonId, extra = {}) => ({ id, eventId: id, title: id, timelineId: 'w', amount: 50, date, eventType, status, obligationPersonId, ...extra });

describe('printed closing of a month', () => {
  it('names who has to pay, who has to be paid and who paid outside the month', () => {
    const events = [
      event('quota', '2026-11-05', EventType.INCOME, EventStatus.PENDING, 'p1'),
      event('cleaning', '2026-11-06', EventType.EXPENSE, EventStatus.PENDING, 'p2'),
      event('old quota', '2026-10-05', EventType.INCOME, EventStatus.RECEIVED, 'p3', { receiptDate: '2026-11-10' })
    ];
    const html = boardClosingHtml(computeBoardClosing({ timelines, events, month: '2026-11' }), {
      timeboard: { description: 'Demo' }, persons, month: '2026-11', language: 'pt', t: createT('pt')
    });
    // Open items name the person after the description; items paid outside the month have their own column
    persons.forEach((person) => expect(html).toMatch(new RegExp(`(<td class="person">|<span class="who">· )${person.personName}<`)));
  });
});
