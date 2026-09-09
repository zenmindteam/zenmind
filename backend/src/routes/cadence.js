import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import CadenceTask from '../models/CadenceTask.js';
import { generateAICompletion } from '../ai/aiProvider.js';

const router = Router();
router.use(requireAuth);

/**
 * ── GET /api/cadence/tasks ───────────────────────────────────
 * Fetch tasks for authenticated user, optional date or state filters.
 */
router.get('/tasks', async (req, res) => {
  try {
    const { date, state, priority, search } = req.query;
    const filter = { userId: req.user.id };

    if (date) {
      filter.scheduledDate = date;
    }
    if (state) {
      if (state.includes(',')) {
        filter.state = { $in: state.split(',') };
      } else {
        filter.state = state;
      }
    }
    if (priority) {
      filter.priority = Number(priority);
    }
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { notes: { $regex: search, $options: 'i' } },
      ];
    }

    const tasks = await CadenceTask.find(filter).sort({ priority: 1, createdAt: -1 }).lean();
    res.json({ ok: true, tasks });
  } catch (err) {
    console.error('[Cadence] get tasks error:', err.message);
    res.status(500).json({ error: 'Failed to fetch Cadence tasks.' });
  }
});

/**
 * ── POST /api/cadence/tasks ──────────────────────────────────
 * Create a new task.
 */
router.post('/tasks', async (req, res) => {
  try {
    const {
      title,
      priority = 2,
      energyRequired = 'medium',
      context = 'anywhere',
      estimatedMinutes = 25,
      firstStep = '',
      scheduledDate,
      scheduledTime,
      projectName = 'General',
      notes = '',
      state = 'scheduled',
      steps = [],
    } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Task title is required.' });
    }

    const task = await CadenceTask.create({
      userId: req.user.id,
      title: title.trim(),
      priority: Number(priority) || 2,
      energyRequired,
      context,
      estimatedMinutes: Number(estimatedMinutes) || 25,
      firstStep: firstStep.trim(),
      scheduledDate: scheduledDate || new Date().toISOString().split('T')[0],
      scheduledTime,
      projectName: projectName.trim() || 'General',
      notes,
      state,
      steps,
    });

    res.status(201).json({ ok: true, task });
  } catch (err) {
    console.error('[Cadence] create task error:', err.message);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

/**
 * ── PATCH /api/cadence/tasks/:id ─────────────────────────────
 * Update task fields, steps, or state.
 */
router.patch('/tasks/:id', async (req, res) => {
  try {
    const task = await CadenceTask.findOne({ _id: req.params.id, userId: req.user.id });
    if (!task) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    const allowed = [
      'title', 'priority', 'energyRequired', 'context', 'estimatedMinutes',
      'actualMinutes', 'firstStep', 'scheduledDate', 'scheduledTime', 'projectName',
      'notes', 'state', 'steps', 'blockedReason'
    ];

    allowed.forEach(field => {
      if (req.body[field] !== undefined) {
        task[field] = req.body[field];
      }
    });

    if (req.body.state === 'done' && !task.completedAt) {
      task.completedAt = new Date();
    } else if (req.body.state && req.body.state !== 'done') {
      task.completedAt = null;
    }

    await task.save();
    res.json({ ok: true, task });
  } catch (err) {
    console.error('[Cadence] update task error:', err.message);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

/**
 * ── DELETE /api/cadence/tasks/:id ────────────────────────────
 * Delete a task.
 */
router.delete('/tasks/:id', async (req, res) => {
  try {
    const result = await CadenceTask.deleteOne({ _id: req.params.id, userId: req.user.id });
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }
    res.json({ ok: true, message: 'Task deleted successfully.' });
  } catch (err) {
    console.error('[Cadence] delete task error:', err.message);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

/**
 * ── POST /api/cadence/tasks/:id/complete ─────────────────────
 * Mark a task complete with execution timestamp.
 */
router.post('/tasks/:id/complete', async (req, res) => {
  try {
    const { actualMinutes } = req.body;
    const task = await CadenceTask.findOne({ _id: req.params.id, userId: req.user.id });
    if (!task) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    task.state = 'done';
    task.completedAt = new Date();
    if (actualMinutes !== undefined) {
      task.actualMinutes = Number(actualMinutes) || task.estimatedMinutes || 25;
    }

    await task.save();
    res.json({ ok: true, task });
  } catch (err) {
    console.error('[Cadence] complete task error:', err.message);
    res.status(500).json({ error: 'Failed to complete task.' });
  }
});

/**
 * ── POST /api/cadence/tasks/:id/postpone ─────────────────────
 * Postpone a task with reason tracking.
 */
router.post('/tasks/:id/postpone', async (req, res) => {
  try {
    const { newDate, reason } = req.body;
    const task = await CadenceTask.findOne({ _id: req.params.id, userId: req.user.id });
    if (!task) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    task.postponeCount = (task.postponeCount || 0) + 1;
    if (reason) {
      task.postponeReasons = task.postponeReasons || [];
      task.postponeReasons.push(reason);
    }
    if (newDate) {
      task.scheduledDate = newDate;
    }

    await task.save();
    res.json({ ok: true, task });
  } catch (err) {
    console.error('[Cadence] postpone task error:', err.message);
    res.status(500).json({ error: 'Failed to postpone task.' });
  }
});

/**
 * ── POST /api/cadence/ai/brain-dump ──────────────────────────
 * Freeform thoughts/voice text -> AI decomposition into structured tasks.
 */
router.post('/ai/brain-dump', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Brain dump text is required.' });
    }

    const systemPrompt = `You are an expert executive functioning coach and GTD task strategist.
Break down the user's unstructured brain dump into a clean, JSON structured list of actionable tasks and someday items.
Return ONLY valid JSON in the exact format:
{
  "tasks": [
    {
      "title": "Clear, actionable task title starting with a strong verb",
      "firstStep": "Immediate, 2-minute micro action to overcome inertia",
      "estimatedMinutes": 25,
      "priority": 1,
      "energyRequired": "medium"
    }
  ],
  "someday": [
    {
      "title": "Aspirations, ideas, or items with no clear timeline",
      "notes": "Optional context"
    }
  ]
}
Priority must be 1 (high leverage must-do), 2 (standard priority), or 3 (low priority / if time permits).
EnergyRequired must be "low", "medium", or "high".
Output raw valid JSON only without markdown, backticks, or code blocks.`;

    const userPrompt = `Brain Dump:\n"""${text.trim()}"""`;

    const raw = await generateAICompletion({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      temperature: 0.2,
      maxTokens: 700,
    });

    if (!raw) {
      return res.status(500).json({ error: 'AI service failed to process brain dump.' });
    }

    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return res.status(500).json({ error: 'Could not parse structured tasks from AI response.' });
    }

    const parsed = JSON.parse(match[0]);
    res.json({ ok: true, result: parsed });
  } catch (err) {
    console.error('[Cadence] brain dump error:', err.message);
    res.status(500).json({ error: 'Failed to decompose brain dump.' });
  }
});

/**
 * ── POST /api/cadence/ai/weekly-review ───────────────────────
 * Analyzes performance stats and produces executive functioning review.
 */
router.post('/ai/weekly-review', async (req, res) => {
  try {
    const { stats } = req.body;
    const systemPrompt = `You are a high-performance productivity coach analyzing weekly task execution data on ZenMind.
Review the user's metrics and deliver a concise, punchy, motivating behavioral analysis.
Highlight their momentum, pinpoint friction points, and provide 2 specific tactical recommendations for next week.
Format in clean, warm conversational paragraphs. Avoid robotic buzzwords.`;

    const userPrompt = `Weekly Execution Data:
- Planned Tasks: ${stats?.totalPlanned || 0}
- Completed Tasks: ${stats?.totalCompleted || 0}
- Postponed Count: ${stats?.totalPostponed || 0}
- Postponement Friction Breakdown: ${JSON.stringify(stats?.postponeBreakdown || [])}
- Sample Completed: ${JSON.stringify(stats?.sampleCompleted || [])}
- Sample Postponed: ${JSON.stringify(stats?.samplePostponed || [])}`;

    const review = await generateAICompletion({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      temperature: 0.4,
      maxTokens: 600,
    });

    res.json({ ok: true, review: review || 'Keep building consistency one day at a time.' });
  } catch (err) {
    console.error('[Cadence] weekly review error:', err.message);
    res.status(500).json({ error: 'Failed to generate weekly review.' });
  }
});

export default router;
