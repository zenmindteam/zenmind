import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import PulseHabit from '../models/PulseHabit.js';
import PulseHabitEntry from '../models/PulseHabitEntry.js';
import { generateAICompletion } from '../ai/aiProvider.js';

const router = Router();
router.use(requireAuth);

const getTodayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * ── GET /api/pulse/habits ─────────────────────────────────────
 * Get active/paused habits with today's entry status and streaks.
 */
router.get('/habits', async (req, res) => {
  try {
    const todayStr = req.query.date || getTodayStr();
    const habits = await PulseHabit.find({
      userId: req.user.id,
      status: { $in: ['active', 'paused'] },
    }).sort({ createdAt: -1 }).lean();

    const todayEntries = await PulseHabitEntry.find({
      userId: req.user.id,
      date: todayStr,
    }).lean();

    const entryMap = {};
    todayEntries.forEach(e => {
      entryMap[e.habitId.toString()] = e;
    });

    const enriched = habits.map(h => ({
      ...h,
      todayEntry: entryMap[h._id.toString()] || null,
    }));

    res.json({ ok: true, habits: enriched });
  } catch (err) {
    console.error('[Pulse] get habits error:', err.message);
    res.status(500).json({ error: 'Failed to fetch habits.' });
  }
});

/**
 * ── POST /api/pulse/habits ────────────────────────────────────
 * Create a new atomic habit.
 */
router.post('/habits', async (req, res) => {
  try {
    const {
      title,
      description = '',
      category = 'Mind',
      measurementType = 'binary',
      targetValue = 1,
      minimumValue = 1,
      unit = 'times',
      frequencyType = 'daily',
      frequencyDays = [1, 2, 3, 4, 5, 6, 7],
      cueType = 'routine',
      cueText = '',
      preferredTime = 'Anytime',
      difficulty = 'easy',
    } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Habit title is required.' });
    }

    const habit = await PulseHabit.create({
      userId: req.user.id,
      title: title.trim(),
      description: description.trim(),
      category,
      measurementType,
      targetValue: Number(targetValue) || 1,
      minimumValue: Number(minimumValue) || 1,
      unit,
      frequencyType,
      frequencyDays,
      cueType,
      cueText: cueText.trim(),
      preferredTime,
      difficulty,
      status: 'active',
      currentStreak: 0,
      bestStreak: 0,
    });

    res.status(201).json({ ok: true, habit });
  } catch (err) {
    console.error('[Pulse] create habit error:', err.message);
    res.status(500).json({ error: 'Failed to create habit.' });
  }
});

/**
 * ── PATCH /api/pulse/habits/:id ───────────────────────────────
 * Update habit properties (target, cue, status).
 */
router.patch('/habits/:id', async (req, res) => {
  try {
    const habit = await PulseHabit.findOne({ _id: req.params.id, userId: req.user.id });
    if (!habit) {
      return res.status(404).json({ error: 'Habit not found.' });
    }

    const allowed = [
      'title', 'description', 'category', 'measurementType', 'targetValue',
      'minimumValue', 'unit', 'frequencyType', 'frequencyDays', 'cueType',
      'cueText', 'preferredTime', 'difficulty', 'status'
    ];

    allowed.forEach(field => {
      if (req.body[field] !== undefined) {
        habit[field] = req.body[field];
      }
    });

    await habit.save();
    res.json({ ok: true, habit });
  } catch (err) {
    console.error('[Pulse] update habit error:', err.message);
    res.status(500).json({ error: 'Failed to update habit.' });
  }
});

/**
 * ── DELETE /api/pulse/habits/:id ──────────────────────────────
 * Delete a habit and its entries.
 */
router.delete('/habits/:id', async (req, res) => {
  try {
    const habit = await PulseHabit.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!habit) {
      return res.status(404).json({ error: 'Habit not found.' });
    }
    await PulseHabitEntry.deleteMany({ habitId: req.params.id, userId: req.user.id });
    res.json({ ok: true, message: 'Habit deleted successfully.' });
  } catch (err) {
    console.error('[Pulse] delete habit error:', err.message);
    res.status(500).json({ error: 'Failed to delete habit.' });
  }
});

/**
 * ── POST /api/pulse/habits/:id/log ────────────────────────────
 * Check-in habit execution: completed, partial (showed-up), skipped, or missed.
 */
router.post('/habits/:id/log', async (req, res) => {
  try {
    const { status, date = getTodayStr(), value, mood, note, missReason } = req.body;
    const habit = await PulseHabit.findOne({ _id: req.params.id, userId: req.user.id });
    if (!habit) {
      return res.status(404).json({ error: 'Habit not found.' });
    }

    if (status === 'uncomplete') {
      // Remove entry
      await PulseHabitEntry.findOneAndDelete({
        userId: req.user.id,
        habitId: habit._id,
        date,
      });

      // Recalculate streak
      const pastEntries = await PulseHabitEntry.find({
        userId: req.user.id,
        habitId: habit._id,
        status: { $in: ['completed', 'partial'] },
      }).sort({ date: -1 }).limit(30).lean();

      habit.currentStreak = pastEntries.length;
      await habit.save();

      return res.json({ ok: true, habit, entry: null });
    }

    // Upsert entry
    const entry = await PulseHabitEntry.findOneAndUpdate(
      { userId: req.user.id, habitId: habit._id, date },
      {
        status,
        value: value !== undefined ? Number(value) : (status === 'partial' ? habit.minimumValue : habit.targetValue),
        targetValue: habit.targetValue,
        mood,
        note,
        missReason,
        completedAt: (status === 'completed' || status === 'partial') ? new Date() : null,
      },
      { upsert: true, new: true }
    );

    // Update streaks
    if (status === 'completed' || status === 'partial') {
      habit.currentStreak = (habit.currentStreak || 0) + 1;
      if (habit.currentStreak > (habit.bestStreak || 0)) {
        habit.bestStreak = habit.currentStreak;
      }
    } else if (status === 'missed') {
      habit.currentStreak = 0;
    }
    await habit.save();

    res.json({ ok: true, habit, entry });
  } catch (err) {
    console.error('[Pulse] log habit error:', err.message);
    res.status(500).json({ error: 'Failed to log habit.' });
  }
});

/**
 * ── GET /api/pulse/history ────────────────────────────────────
 * Get history matrix of entries across recent dates.
 */
router.get('/history', async (req, res) => {
  try {
    const days = Math.min(60, Number(req.query.days) || 14);
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    const startStr = startDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const entries = await PulseHabitEntry.find({
      userId: req.user.id,
      date: { $gte: startStr },
    }).sort({ date: -1 }).lean();

    res.json({ ok: true, entries });
  } catch (err) {
    console.error('[Pulse] get history error:', err.message);
    res.status(500).json({ error: 'Failed to fetch habit history.' });
  }
});

/**
 * ── POST /api/pulse/ai/optimize-routine ───────────────────────
 * Converts vague intentions into a high-probability behavioral routine.
 */
router.post('/ai/optimize-routine', async (req, res) => {
  try {
    const { title, category } = req.body;
    if (!title) {
      return res.status(400).json({ error: 'Habit title is required.' });
    }

    const systemPrompt = `You are a behavioral psychologist and habit formation expert on ZenMind.
Given a user's desired habit and category, output a JSON object with:
- targetValue: number (realistic target, e.g. 20-30 for meditation/reading/workout)
- minimumValue: number (the tiny "showed up" baseline threshold to defeat inertia, e.g. 2-5)
- unit: string ('min', 'pages', 'reps', 'times', etc.)
- cueText: string (a tangible routine anchor, e.g. 'After evening dinner', 'Morning coffee', 'When opening laptop')
- preferredTime: string ('Morning' | 'Afternoon' | 'Evening' | 'Anytime')
- rationale: string (1 warm, encouraging sentence explaining why this cue and micro-minimum work together)

Output raw valid JSON only without markdown or backticks.`;

    const userPrompt = `Habit: "${title}" | Category: "${category || 'Mind'}"`;

    const raw = await generateAICompletion({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      temperature: 0.2,
      maxTokens: 500,
    });

    if (!raw) {
      return res.status(500).json({ error: 'AI failed to optimize routine.' });
    }

    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return res.status(500).json({ error: 'Failed to parse AI optimization response.' });
    }

    const parsed = JSON.parse(match[0]);
    res.json({ ok: true, routine: parsed });
  } catch (err) {
    console.error('[Pulse] optimize routine error:', err.message);
    res.status(500).json({ error: 'Failed to optimize routine.' });
  }
});

/**
 * ── POST /api/pulse/ai/pattern-analysis ───────────────────────
 * Analyzes real habit completion facts and provides behavioral reflection.
 */
router.post('/ai/pattern-analysis', async (req, res) => {
  try {
    const habits = await PulseHabit.find({ userId: req.user.id, status: 'active' }).lean();
    const entries = await PulseHabitEntry.find({ userId: req.user.id }).sort({ date: -1 }).limit(100).lean();

    const facts = habits.map(h => {
      const hEntries = entries.filter(e => e.habitId.toString() === h._id.toString());
      const completed = hEntries.filter(e => e.status === 'completed').length;
      const partial = hEntries.filter(e => e.status === 'partial').length;
      const missed = hEntries.filter(e => e.status === 'missed').length;
      return {
        title: h.title,
        cue: h.cueText || h.preferredTime,
        target: `${h.targetValue} ${h.unit}`,
        minimum: `${h.minimumValue} ${h.unit}`,
        completedCount: completed,
        showedUpCount: partial,
        missedCount: missed,
      };
    });

    const systemPrompt = `You are an evidence-based behavioral data analyst on ZenMind.
Analyze the user's actual habit completion data and output a JSON object with:
- consistencyScore: number (0 - 100 based on completed + showedUp ratios)
- keyObservation: string (1-2 clear sentences on what the data objectively reveals)
- recommendedAdjustment: string (1 gentle, concrete schedule or micro-target tweak)
- strengthHighlight: string (1 positive behavioral pattern to celebrate and reinforce)

Output raw valid JSON only without markdown or backticks.`;

    const userPrompt = `Behavioral Data: ${JSON.stringify(facts)}`;

    const raw = await generateAICompletion({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      temperature: 0.3,
      maxTokens: 600,
    });

    if (!raw) {
      return res.status(500).json({ error: 'AI analysis unavailable right now.' });
    }

    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return res.status(500).json({ error: 'Failed to parse AI analysis.' });
    }

    const parsed = JSON.parse(match[0]);
    res.json({ ok: true, analysis: parsed });
  } catch (err) {
    console.error('[Pulse] pattern analysis error:', err.message);
    res.status(500).json({ error: 'Failed to analyze habit patterns.' });
  }
});

/**
 * ── POST /api/pulse/ai/coping-strategy ────────────────────────
 * Generates an If-Then implementation intention when an obstacle occurs.
 */
router.post('/ai/coping-strategy', async (req, res) => {
  try {
    const { habitTitle, missReason } = req.body;
    const systemPrompt = `You are a behavioral psychologist specializing in implementation intentions and coping strategies.
Given a habit and a specific barrier, output a JSON object with:
- ifThenPlan: string ("If [friction situation occurs], then I will [concrete micro-response]")
- tinyAlternative: string (the smallest 2-minute fallback action so the day is never zero)
- encouragement: string (1 short sentence normalizing setbacks and encouraging self-compassion)

Output raw valid JSON only without markdown or backticks.`;

    const userPrompt = `Habit: "${habitTitle || 'Daily Habit'}" | Obstacle: "${missReason || 'other'}"`;

    const raw = await generateAICompletion({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      temperature: 0.2,
      maxTokens: 500,
    });

    if (!raw) {
      return res.status(500).json({ error: 'AI coping strategy unavailable.' });
    }

    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return res.status(500).json({ error: 'Failed to parse coping strategy.' });
    }

    const parsed = JSON.parse(match[0]);
    res.json({ ok: true, coping: parsed });
  } catch (err) {
    console.error('[Pulse] coping strategy error:', err.message);
    res.status(500).json({ error: 'Failed to generate coping strategy.' });
  }
});

export default router;
