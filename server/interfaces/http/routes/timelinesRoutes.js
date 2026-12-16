import { Router } from 'express';
import { resourceAccessParam } from '../middleware/timeboardAccess.js';
import { timelineService } from '../../../application/services/TimelineService.js';
import { createT } from '../../../../shared/i18n/index.js';
import { requireCapability } from '../middleware/requireCapability.js';
import { Capability } from '../../../../shared/permissions.js';

const t = createT('en');

export const timelinesRouter = Router();

// Access to the timeboard of the resource in the URL
timelinesRouter.param('id', resourceAccessParam('timeline'));

// GET /api/timelines
timelinesRouter.get('/', async (req, res) => {
  try {
    const { timeboardId, ...query } = req.query;

    const timelines = await timelineService.getAllTimelines(
      timeboardId,
      query
    );

    res.json(timelines);
  } catch (err) {
    console.error('Error fetching timelines:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// GET /api/timelines/:id
timelinesRouter.get('/:id', async (req, res) => {
  try {
    const timeline = await timelineService.getTimelineById(req.params.id, req.query);
    if (!timeline) return res.status(404).json({ error: t('backend.validation.timelineNotFound') });
    res.json(timeline);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// POST /api/timelines
timelinesRouter.post('/', requireCapability(Capability.MANAGE), async (req, res) => {
  try {
    const newTimeline = await timelineService.createTimeline(req.body);
    res.status(201).json(newTimeline);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// PUT /api/timelines/:id
timelinesRouter.put('/:id', requireCapability(Capability.MANAGE), async (req, res) => {
  try {
    const updated = await timelineService.updateTimeline(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: t('backend.validation.timelineNotFound') });
    res.json(updated);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// DELETE /api/timelines/:id
timelinesRouter.delete('/:id', requireCapability(Capability.MANAGE), async (req, res) => {
  try {
    const deleted = await timelineService.deleteTimeline(req.params.id);
    res.json({ success: deleted });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// POST /api/timelines/:id/reset
timelinesRouter.post('/:id/reset', requireCapability(Capability.MANAGE), async (req, res) => {
  try {
    const reset = await timelineService.resetTimeline(req.params.id);
    res.json({ success: reset });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});
