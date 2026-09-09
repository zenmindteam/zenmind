import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import ZenSession from '../models/ZenSession.js';
import ZenMessage from '../models/ZenMessage.js';
import DailyMood from '../models/DailyMood.js';
import JournalEntry from '../models/JournalEntry.js';
import CadenceTask from '../models/CadenceTask.js';
import PulseHabit from '../models/PulseHabit.js';
import PulseHabitEntry from '../models/PulseHabitEntry.js';
import { generateAICompletion } from '../ai/aiProvider.js';

const router = Router();
router.use(requireAuth);

/**
 * GET /api/zen-progress?range=weekly|monthly
 *
 * Unified Multi-Source Wellness & Execution Progress:
 *   - Mood: DailyMood (1-10) + JournalEntry (scaled 1-10) + ZenSession moodScore
 *   - Cadence: Completed tasks & velocity
 *   - Pulse: Habit check-ins (completed & showed up) & streaks
 *   - AI Chat: Sessions & messages
 *   - Total unified wellness actions
 */
router.get('/', async (req, res) => {
  try {
    const range = req.query.range === 'monthly' ? 'monthly' : 'weekly';
    const userId = new mongoose.Types.ObjectId(req.user.id);

    const now = new Date();
    const days = range === 'monthly' ? 30 : 7;
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - (days - 1));
    startDate.setHours(0, 0, 0, 0);

    const startDateStr = startDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // 'YYYY-MM-DD'
    const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    // Build labels and date keys array
    const labels = [];
    const dateKeys = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const iso = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      dateKeys.push(iso);
      if (range === 'weekly') {
        labels.push(d.toLocaleDateString('en-IN', { weekday: 'short' }));
      } else {
        labels.push(d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }));
      }
    }

    // ── 1. Sessions per day & Category breakdown ────────────────────────────
    const [sessionAgg, catAgg] = await Promise.all([
      ZenSession.aggregate([
        { $match: { userId, createdAt: { $gte: startDate } } },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' }
            },
            count: { $sum: 1 },
            avgMood: { $avg: '$moodScore' },
          }
        }
      ]),
      ZenSession.aggregate([
        { $match: { userId, createdAt: { $gte: startDate } } },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ])
    ]);

    const sessionMap = {};
    sessionAgg.forEach(s => { sessionMap[s._id] = { count: s.count, mood: s.avgMood }; });

    const categoryBreakdown = {};
    catAgg.forEach(c => { if (c._id) categoryBreakdown[c._id] = c.count; });

    // ── 2. Messages per day ──────────────────────────────────────────────────
    const userSessionIds = await ZenSession
      .find({ userId: req.user.id })
      .distinct('_id');

    const msgAgg = await ZenMessage.aggregate([
      {
        $match: {
          sessionId: { $in: userSessionIds },
          role: 'user',
          createdAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' }
          },
          count: { $sum: 1 }
        }
      }
    ]);
    const msgMap = {};
    msgAgg.forEach(m => { msgMap[m._id] = m.count; });

    // ── 3. Active Daily Moods & Mood Journal Entries ─────────────────────────
    const [dailyMoods, journalEntries] = await Promise.all([
      DailyMood.find({
        userId: req.user.id,
        $or: [{ createdAt: { $gte: startDate } }, { day: { $gte: startDateStr } }]
      }).select('day score note').lean(),
      JournalEntry.find({
        userId: req.user.id,
        $or: [{ createdAt: { $gte: startDate } }, { day: { $gte: startDateStr } }]
      }).select('day moodScore moodLabel createdAt').lean()
    ]);

    const moodMap = {};
    dailyMoods.forEach(m => {
      const key = m.day || (m.createdAt ? m.createdAt.toISOString().slice(0, 10) : null);
      if (key) moodMap[key] = m.score;
    });

    const journalMap = {};
    journalEntries.forEach(j => {
      const key = j.day || (j.createdAt ? j.createdAt.toISOString().slice(0, 10) : null);
      if (key) {
        // Journal entry mood is 1-5, scale to 1-10 (e.g. 1->2, 3->6, 5->10)
        const scaledScore = j.moodScore ? Math.min(10, Math.round(j.moodScore * 2)) : null;
        if (!moodMap[key] && scaledScore) {
          moodMap[key] = scaledScore;
        }
        journalMap[key] = (journalMap[key] || 0) + 1;
      }
    });

    // ── 4. Cadence Task Execution Metrics ────────────────────────────────────
    const cadenceTasks = await CadenceTask.find({
      userId: req.user.id,
      state: 'done',
      $or: [
        { completedAt: { $gte: startDate } },
        { scheduledDate: { $gte: startDateStr } }
      ]
    }).select('completedAt scheduledDate priority estimatedMinutes').lean();

    const cadenceMap = {};
    cadenceTasks.forEach(t => {
      let key = null;
      if (t.completedAt) {
        key = new Date(t.completedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      } else if (t.scheduledDate) {
        key = t.scheduledDate;
      }
      if (key) {
        cadenceMap[key] = (cadenceMap[key] || 0) + 1;
      }
    });

    // ── 5. Pulse Habit Check-ins & Streaks ───────────────────────────────────
    const [pulseEntries, pulseHabits] = await Promise.all([
      PulseHabitEntry.find({
        userId: req.user.id,
        date: { $gte: startDateStr },
        status: { $in: ['completed', 'partial'] }
      }).select('date status habitId').lean(),
      PulseHabit.find({ userId: req.user.id, status: 'active' }).select('currentStreak category').lean()
    ]);

    const pulseMap = {};
    pulseEntries.forEach(e => {
      if (e.date) {
        pulseMap[e.date] = (pulseMap[e.date] || 0) + 1;
      }
    });

    // Habit categories into breakdown
    pulseHabits.forEach(h => {
      if (h.category) {
        categoryBreakdown[h.category] = (categoryBreakdown[h.category] || 0) + 1;
      }
    });

    const highestStreak = pulseHabits.reduce((max, h) => Math.max(max, h.currentStreak || 0), 0);

    // ── 6. Build Daily Normalized Arrays ────────────────────────────────────
    const sessionsPerDay = [];
    const messagesPerDay = [];
    const moodPerDay = [];
    const cadenceCompletedPerDay = [];
    const pulseCompletedPerDay = [];
    const activityPerDay = [];

    for (let i = 0; i < days; i++) {
      const key = dateKeys[i];
      const sessCount = sessionMap[key]?.count || 0;
      const msgCount = msgMap[key] || 0;
      const cadCount = cadenceMap[key] || 0;
      const pulCount = pulseMap[key] || 0;
      const jnlCount = journalMap[key] || 0;

      sessionsPerDay.push(sessCount);
      messagesPerDay.push(msgCount);
      cadenceCompletedPerDay.push(cadCount);
      pulseCompletedPerDay.push(pulCount);

      // Mood: Priority: Active DailyMood / Journal -> Session average mood
      const activeMood = moodMap[key] || null;
      const passiveMood = sessionMap[key]?.mood ? Math.round(sessionMap[key].mood) : null;
      moodPerDay.push(activeMood ?? passiveMood);

      // Total unified wellness actions for this day
      activityPerDay.push(sessCount + cadCount + pulCount + jnlCount);
    }

    // ── 7. Summary Stats ────────────────────────────────────────────────────
    const totalSessions = sessionsPerDay.reduce((a, b) => a + b, 0);
    const totalMessages = messagesPerDay.reduce((a, b) => a + b, 0);
    const totalCadenceCompleted = cadenceCompletedPerDay.reduce((a, b) => a + b, 0);
    const totalPulseCheckIns = pulseCompletedPerDay.reduce((a, b) => a + b, 0);
    const totalJournalEntries = Object.values(journalMap).reduce((a, b) => a + b, 0);
    const totalActions = totalSessions + totalCadenceCompleted + totalPulseCheckIns + totalJournalEntries;

    const moodValues = moodPerDay.filter(m => m !== null && m > 0);
    const avgMood = moodValues.length
      ? Math.round((moodValues.reduce((a, b) => a + b, 0) / moodValues.length) * 10) / 10
      : null;

    // Consecutive active days streak (activity > 0 or mood logged)
    let currentStreak = 0;
    for (let i = days - 1; i >= 0; i--) {
      if (activityPerDay[i] > 0 || moodPerDay[i] !== null) {
        currentStreak++;
      } else if (i === days - 1) {
        // If today is still empty, check yesterday before resetting
        continue;
      } else {
        break;
      }
    }
    const finalStreak = Math.max(currentStreak, highestStreak);

    // ── 8. Consistency Rate per Day (%) ─────────────────────────────────────
    const consistencyPerDay = [];
    for (let i = 0; i < days; i++) {
      const cad = cadenceCompletedPerDay[i] || 0;
      const pul = pulseCompletedPerDay[i] || 0;
      const hasMood = moodPerDay[i] !== null && moodPerDay[i] > 0;
      let rate = 0;
      if (hasMood && (cad > 0 || pul > 0)) rate = 100;
      else if (cad > 0 && pul > 0) rate = 100;
      else if (cad > 0 || pul > 0 || hasMood) rate = 65;
      consistencyPerDay.push(rate);
    }

    // ── 9. Emotional State & Mood Distribution ──────────────────────────────
    let thrivingDays = 0; // 8-10
    let balancedDays = 0; // 5-7
    let roughDays = 0;    // 1-4
    moodValues.forEach(score => {
      if (score >= 8) thrivingDays++;
      else if (score >= 5) balancedDays++;
      else if (score > 0) roughDays++;
    });

    const moodDistribution = {
      thriving: thrivingDays,
      balanced: balancedDays,
      rough: roughDays,
      totalLogged: moodValues.length,
    };

    // ── 10. Self-Care vs Task Execution Ratio ───────────────────────────────
    const selfCareActions = totalPulseCheckIns + totalJournalEntries + moodValues.length;
    const workActions = totalCadenceCompleted;
    const careVsWork = {
      selfCareActions,
      workActions,
      selfCareRatio: (selfCareActions + workActions > 0)
        ? Math.round((selfCareActions / (selfCareActions + workActions)) * 100)
        : 50,
      workRatio: (selfCareActions + workActions > 0)
        ? Math.round((workActions / (selfCareActions + workActions)) * 100)
        : 50,
    };

    res.json({
      range,
      labels,
      dateKeys,
      sessionsPerDay,
      messagesPerDay,
      moodPerDay,
      cadenceCompletedPerDay,
      pulseCompletedPerDay,
      activityPerDay,
      consistencyPerDay,
      moodDistribution,
      careVsWork,
      categoryBreakdown,
      summary: {
        totalSessions,
        totalMessages,
        totalCadenceCompleted,
        totalPulseCheckIns,
        totalJournalEntries,
        totalActions,
        avgMood,
        streak: finalStreak,
        daysTracked: days,
        hasActivity: totalActions > 0 || moodValues.length > 0,
      }
    });
  } catch (err) {
    console.error('[ZenProgress] Unified error:', err);
    res.status(500).json({ error: 'Failed to load progress data' });
  }
});

/**
 * GET /api/zen-progress/ai-insights?range=weekly|monthly
 *
 * Real AI Wellness & Momentum Synthesis:
 * Uses Groq / Gemini via generateAICompletion to deliver a tailored,
 * encouraging analysis of the user's emotional and execution trajectory.
 */
router.get('/ai-insights', async (req, res) => {
  try {
    const range = req.query.range === 'monthly' ? 'monthly' : 'weekly';
    const userId = req.user.id;

    // Quick fetch of user's recent metrics
    const now = new Date();
    const days = range === 'monthly' ? 30 : 7;
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - (days - 1));
    const startDateStr = startDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const [moods, tasks, habitEntries, habits] = await Promise.all([
      DailyMood.find({ userId, day: { $gte: startDateStr } }).select('score day note').lean(),
      CadenceTask.find({ userId, state: 'done', completedAt: { $gte: startDate } }).select('title priority').limit(10).lean(),
      PulseHabitEntry.find({ userId, date: { $gte: startDateStr }, status: { $in: ['completed', 'partial'] } }).limit(20).lean(),
      PulseHabit.find({ userId, status: 'active' }).select('title currentStreak').lean(),
    ]);

    const avgMood = moods.length
      ? (moods.reduce((sum, m) => sum + m.score, 0) / moods.length).toFixed(1)
      : 'Not enough mood entries yet';

    const systemPrompt = `You are Zeni, an empathetic, evidence-based psychological wellness and productivity coach for ZenMind.
Analyze the user's actual progress data and provide a warm, encouraging, realistic 3-part synthesis:
1. "Your Trajectory": Honest assessment of their emotional and action momentum (highlighting consistency, not perfection).
2. "Observed Pattern": A psychology-backed correlation between their mood, habit check-ins, or task execution.
3. "Micro Recommendation": ONE specific, low-friction action for the coming days to maintain momentum.
Keep it strictly under 130 words, deeply warm, authentic, and without robotic jargon.`;

    const userPayload = `Range: ${range} (${days} days)
- Mood Logged Entries: ${moods.length} entries (Average Mood: ${avgMood}/10)
- Cadence Tasks Completed: ${tasks.length} tasks (e.g. ${tasks.map(t => t.title).slice(0, 3).join(', ') || 'None'})
- Pulse Habit Check-ins: ${habitEntries.length} check-ins across ${habits.length} active habits (Top streak: ${habits.reduce((m, h) => Math.max(m, h.currentStreak || 0), 0)} days)
- Notes mentioned: ${moods.filter(m => m.note).map(m => m.note).slice(0, 2).join('; ') || 'None'}`;

    const completion = await generateAICompletion({
      systemPrompt,
      userMessage: userPayload,
      temperature: 0.7,
      maxTokens: 350,
    });

    res.json({
      ok: true,
      range,
      insight: completion.content || "You're taking intentional steps forward. Showing up for your habits and check-ins builds psychological resilience day by day.",
    });
  } catch (err) {
    console.error('[ZenProgress] AI Insights error:', err.message);
    res.json({
      ok: true,
      insight: "Every small step counts. Maintaining consistency with your daily check-ins and tasks is laying the foundation for lasting mental clarity.",
    });
  }
});

// ── POST /api/zen-progress/mood
router.post('/mood', async (req, res) => {
  try {
    const score = Number(req.body.score);
    if (!score || score < 1 || score > 10) {
      return res.status(400).json({ error: 'score must be between 1 and 10' });
    }
    const note = String(req.body.note || '').slice(0, 200);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const mood = await DailyMood.findOneAndUpdate(
      { userId: req.user.id, day: today },
      { $set: { score, note } },
      { upsert: true, new: true }
    );

    res.json({ ok: true, mood });
  } catch (err) {
    console.error('[ZenProgress] mood save error:', err.message);
    res.status(500).json({ error: 'Failed to save mood' });
  }
});

// ── GET /api/zen-progress/mood/today
router.get('/mood/today', async (req, res) => {
  try {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const mood = await DailyMood.findOne({ userId: req.user.id, day: today });
    res.json({ checkedIn: !!mood, score: mood?.score || null, note: mood?.note || '' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to check mood status' });
  }
});

export default router;

