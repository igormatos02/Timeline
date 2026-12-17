import { EventType, PersonType, TimelineType, isPocketTransferEvent } from '../../enums/index.js';
import { movementEntityCategory } from '../../utils/entityGroups.js';

/** A task without a fixed date that is not done: shown in the floating stack, not on the timeline. */
export const isFloatingTask = (ev) =>
  Boolean(
    (ev.category === EventType.TODO || ev.category === 'todo' || ev.category === 'tarefa' || ev.eventType === EventType.TODO || ev.timelineType === TimelineType.TODO || ev.timeline_type === TimelineType.TODO) &&
    ev.isCompleted === false &&
    !ev.date
  );

/**
 * Whether an event belongs to an entity (person / unit / company), matched by id, name or identification,
 * also through the timeboard persons. Shared notices belong to every entity.
 */
export function eventMatchesEntity(ev, targetEntityId, persons) {
  // Shared notices (reminders / diaries shown to individual users) belong to every entity view
  if (ev?.isSharedNotice) return true;
  if (!targetEntityId) return true;
  if (!ev) return false;
  const target = String(targetEntityId).trim().toLowerCase();

  // Direct IDs and foreign keys across schemas
  const candidateIds = [
    ev.obligationPersonId,
    ev.obligation_person_id,
    ev.personId,
    ev.person_id,
    ev.obligationPerson?.id,
    ev.obligationPerson?.personId,
    ev.obligation_person?.id,
    ev.obligation_person?.person_id,
    ev.person?.id
  ].filter(Boolean).map((v) => String(v).trim().toLowerCase());

  if (candidateIds.includes(target)) return true;

  // Names
  const candidateNames = [
    ev.obligationPersonName,
    ev.obligation_person_name,
    ev.obligationPerson?.personName,
    ev.obligationPerson?.person_name,
    ev.obligationPerson?.name,
    ev.obligation_person?.personName,
    ev.obligation_person?.person_name,
    ev.obligation_person?.name,
    ev.person?.name,
    ev.person?.personName
  ].filter(Boolean).map((v) => String(v).trim().toLowerCase());

  if (candidateNames.some((n) => n === target || n.includes(target) || target.includes(n))) return true;

  // Identifications / NIF / CPF
  const candidateCodes = [
    ev.obligatorIdentification,
    ev.obligator_identification,
    ev.obligationIdentifier,
    ev.obligation_identifier,
    ev.obligationPerson?.obligatorIdentification,
    ev.obligationPerson?.obligator_identification,
    ev.obligationPerson?.identification,
    ev.obligation_person?.obligatorIdentification,
    ev.obligation_person?.obligator_identification,
    ev.obligation_person?.identification
  ].filter(Boolean).map((v) => String(v).trim().toLowerCase());

  if (candidateCodes.includes(target)) return true;

  // Cross reference with timeboardPersons (only if persons loaded)
  const currentPersons = persons;
  if (currentPersons && currentPersons.length > 0) {
    for (const pid of candidateIds) {
      const matched = currentPersons.find((p) => String(p.id).trim().toLowerCase() === pid);
      if (matched) {
        const mName = String(matched.personName || matched.person_name || matched.name || '').trim().toLowerCase();
        const mCode = String(matched.obligatorIdentification || matched.obligator_identification || matched.identification || '').trim().toLowerCase();
        if (mName && (mName === target || mName.includes(target) || target.includes(mName))) return true;
        if (mCode && mCode === target) return true;
      }
    }

    // Reverse: if targetEntityId is person id, check if candidate names match that person
    const targetPerson = currentPersons.find((p) => String(p.id).trim().toLowerCase() === target);
    if (targetPerson) {
      const tpName = String(targetPerson.personName || targetPerson.person_name || targetPerson.name || '').trim().toLowerCase();
      const tpCode = String(targetPerson.obligatorIdentification || targetPerson.obligator_identification || targetPerson.identification || '').trim().toLowerCase();
      if (tpName && candidateNames.some((n) => n === tpName || n.includes(tpName) || tpName.includes(n))) return true;
      if (tpCode && candidateCodes.includes(tpCode)) return true;
    }
  }

  return false;
}

/** Whether an event is in the scope of a timeline: the balance takes every financial movement, never references. */
export function eventBelongsToTimeline(ev, timelineId, timelineType) {
  if (!ev || ev.isDeleted) return false;
  if (timelineType === TimelineType.BALANCE) {
    const isNonFinancial =
      ev.eventType === EventType.TODO ||
      ev.timelineType === TimelineType.TODO ||
      ev.timeline_type === TimelineType.TODO ||
      ev.category === EventType.TODO ||
      ev.category === 'tarefa' ||
      ev.category === 'todo' ||
      ev.eventType === EventType.FOLLOWUP ||
      ev.timelineType === TimelineType.FOLLOWUP ||
      ev.timeline_type === TimelineType.FOLLOWUP ||
      ev.category === 'followup' ||
      ev.eventType === EventType.REGISTER ||
      ev.timelineType === TimelineType.DIARY ||
      ev.timeline_type === TimelineType.DIARY;
    // References mirror movements already listed under their owner timeline (never count them twice); a transfer
    // between spaces of the account (General / pockets) leaves its total unchanged: shown in the account only
    return !isNonFinancial && !ev.isReference && !isPocketTransferEvent(ev);
  }
  return ev.timelineId === timelineId || ev.timelineOriginId === timelineId || ev.timeline_id === timelineId;
}

/** Entities referenced by the events of a timeline, with their name, type, category and identification, by name. */
export function collectTimelineEntities(timelineEvents, belongsToTimeline, persons) {
  if (!timelineEvents || timelineEvents.length === 0) return [];
  const entityMap = new Map();

  timelineEvents.forEach((ev) => {
    if (!belongsToTimeline(ev)) return;
    const pId = ev.obligationPersonId || ev.obligation_person_id;
    const pObj = ev.obligationPerson || ev.obligation_person;

    if (pId) {
      const idKey = String(pId);
      if (!entityMap.has(idKey)) {
        // Try to enhance with persons data if available
        let matchedName = '';
        let finalType = PersonType.PERSON;
        let idCode = '';
        const matched = (persons || []).find((p) => String(p.id) === idKey);

        if (matched) {
          matchedName = matched.personName || matched.person_name || matched.name || '';
          finalType = matched.type || PersonType.PERSON;
          idCode = matched.obligatorIdentification || matched.obligator_identification || matched.identification || '';
        }

        const pObjName = pObj?.personName || pObj?.person_name || pObj?.name || '';
        const evName = ev.obligationPersonName || ev.obligation_person_name || '';
        if (!idCode) {
          idCode = pObj?.obligatorIdentification || pObj?.obligator_identification || pObj?.identification || ev.obligatorIdentification || ev.obligator_identification || ev.obligationIdentifier || ev.obligation_identifier || '';
        }

        const finalName = matchedName || pObjName || evName || idCode || idKey;
        if (!finalType || finalType === PersonType.PERSON) {
          finalType = pObj?.type || PersonType.PERSON;
        }

        entityMap.set(idKey, {
          id: idKey,
          name: finalName,
          type: finalType,
          category: movementEntityCategory(ev, matched),
          identification: idCode
        });
      }
    } else if (pObj && (pObj.id || pObj.personName || pObj.person_name || pObj.name)) {
      const idKey = String(pObj.id || pObj.personName || pObj.person_name || pObj.name);
      if (!entityMap.has(idKey)) {
        const pObjName = pObj.personName || pObj.person_name || pObj.name || '';
        const evName = ev.obligationPersonName || ev.obligation_person_name || '';
        const idCode = pObj.obligatorIdentification || pObj.obligator_identification || pObj.identification || ev.obligatorIdentification || ev.obligator_identification || '';
        const finalName = pObjName || evName || idCode || idKey;

        entityMap.set(idKey, {
          id: idKey,
          name: finalName,
          type: pObj.type || PersonType.PERSON,
          category: movementEntityCategory(ev),
          identification: idCode
        });
      }
    } else if (ev.obligationPersonName || ev.obligation_person_name || ev.obligatorIdentification || ev.obligator_identification) {
      const idKey = String(ev.obligationPersonName || ev.obligation_person_name || ev.obligatorIdentification || ev.obligator_identification);
      if (!entityMap.has(idKey)) {
        const finalName = ev.obligationPersonName || ev.obligation_person_name || ev.obligatorIdentification || ev.obligator_identification || idKey;
        entityMap.set(idKey, {
          id: idKey,
          name: finalName,
          type: PersonType.PERSON,
          category: movementEntityCategory(ev),
          identification: ev.obligatorIdentification || ev.obligator_identification || ''
        });
      }
    }
  });

  return Array.from(entityMap.values()).sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
}
