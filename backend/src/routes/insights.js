import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import WeeklyInsight from '../models/WeeklyInsight.js';
import JournalEntry from '../models/JournalEntry.js';
import WellnessGoal from '../models/WellnessGoal.js';
import ZenSession from '../models/ZenSession.js';
import Resource from '../models/Resource.js';
import User from '../models/User.js';

import DailyMood from '../models/DailyMood.js';
import { generateAICompletion } from '../ai/aiProvider.js';
import { loadUserMemoryString } from '../ai/memoryExtractor.js';

const router = Router();
router.use(requireAuth);

/* ── helpers ──────────────────────────────────────────────────────────── */

// Get the most recent Sunday (IST) as YYYY-MM-DD
function lastSundayIST() {
  const now = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })
  );
  const day = now.getDay(); // 0=Sun … 6=Sat
  now.setDate(now.getDate() - day);
  return now.toLocaleDateString('en-CA'); // YYYY-MM-DD
}

// 7-day window ending now
function weekWindow() {
  const end   = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 7);
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

/* ── core generator (exported for cron too) ───────────────────────────── */
export async function generateInsightForUser(userId) {
  const weekOf = lastSundayIST();
  const { start, end } = weekWindow();

  // ── 1. Mood & Journal data ────────────────────────────────────────────
  const [journalEntries, dailyMoods, userMemories] = await Promise.all([
    JournalEntry.find({
      userId,
      createdAt: { $gte: start, $lte: end },
    }).select('moodScore moodLabel aiTags aiTone aiSummary content createdAt').lean(),
    DailyMood.find({
      userId,
      createdAt: { $gte: start, $lte: end },
    }).select('score note day createdAt').sort({ createdAt: -1 }).lean(),
    loadUserMemoryString(userId).catch(() => ''),
  ]);

  const entryCount = journalEntries.length;
  const avgMood = entryCount
    ? Math.round((journalEntries.reduce((s, e) => s + (e.moodScore || 3), 0) / entryCount) * 10) / 10
    : null;

  // Dominant tone
  const tones = journalEntries.map(e => e.aiTone).filter(Boolean);
  const toneCount = tones.reduce((acc, t) => { acc[t] = (acc[t] || 0) + 1; return acc; }, {});
  const dominantTone = Object.keys(toneCount).sort((a, b) => toneCount[b] - toneCount[a])[0] || 'neutral';

  // Recurring tags — flatten & count
  const allTags = journalEntries.flatMap(e => e.aiTags || []);
  const tagCount = allTags.reduce((acc, t) => { acc[t] = (acc[t] || 0) + 1; return acc; }, {});
  const recurringTags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t);

  const moodSummary = { avgMood, entryCount, dominantTone, recurringTags };

  // ── 2. Goals data ────────────────────────────────────────────────────
  const goals = await WellnessGoal.find({ userId, isActive: true }).lean();
  const totalGoals = goals.length;
  const weekDates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    weekDates.push(d.toLocaleDateString('en-CA'));
  }
  let completedThisWeek = 0;
  goals.forEach(g => {
    const done = (g.completions || []).filter(c => weekDates.includes(c.date)).length;
    completedThisWeek += done;
  });
  const maxPossible = totalGoals * 7;
  const completionRate = maxPossible > 0 ? Math.round((completedThisWeek / maxPossible) * 100) : 0;
  const goalSummary = { totalGoals, completedThisWeek, completionRate };

  // ── 3. Session data ───────────────────────────────────────────────────
  const zenSessions = await ZenSession.countDocuments({
    userId,
    createdAt: { $gte: start, $lte: end },
  });
  const sessionSummary = { zenSessions, therapySessions: 0 };

  // ── 4. Build Longitudinal Prompt grounded in Master Prompt ─────────────
  const journalSnippets = journalEntries.slice(0, 5).map(e => {
    const text = (e.aiSummary || e.content || '').slice(0, 140);
    return `[Mood: ${e.moodScore || 'N/A'}/5, Tone: ${e.aiTone || 'neutral'}, Tags: ${(e.aiTags || []).join(',')}] "${text}"`;
  }).join('\n');

  const moodLogsSummary = (dailyMoods || []).slice(0, 5).map(m =>
    `[Score: ${m.score}/10 on ${m.day || 'recent'}${m.note ? ` Note: "${m.note.slice(0, 80)}"` : ''}]`
  ).join('\n');

  const moodDesc = avgMood
    ? `Average mood: ${avgMood}/5 (dominant tone: ${dominantTone}). Journal reflections written: ${entryCount}.${recurringTags.length ? ` Recurring themes: ${recurringTags.join(', ')}.` : ''}`
    : (dailyMoods.length > 0 ? `Daily mood check-ins logged: ${dailyMoods.length}.` : `No journal or mood check-in entries logged this week yet.`);

  const goalDesc = totalGoals > 0
    ? `Wellness habits: ${totalGoals} active habits. Completed ${completedThisWeek}/${maxPossible} check-ins (${completionRate}% completion rate).`
    : `No wellness goals tracked this week.`;

  const sessionDesc = zenSessions > 0
    ? `Completed ${zenSessions} supportive session${zenSessions > 1 ? 's' : ''} with Zeni AI.`
    : `No AI chat sessions this week.`;

  const prompt = `You are the Zeni Longitudinal Intelligence & Insight Engine on ZenMind.
Analyze the user's past 7 days of mental wellness signals across journaling, mood ratings, habits, and personal memory context.
Do NOT give generic or repetitive filler. Synthesize their actual thoughts, themes, and habits.

User Context & History:
${userMemories ? `User Life Context / Memories:\n${userMemories}\n` : ''}
Data from this week:
- ${moodDesc}
- ${goalDesc}
- ${sessionDesc}
${journalSnippets ? `Recent Journal Reflections:\n${journalSnippets}\n` : ''}
${moodLogsSummary ? `Recent Daily Mood Ratings:\n${moodLogsSummary}\n` : ''}

Generate a deeply personalized Weekly Insight Report in EXACTLY this JSON structure:
{
  "weekInReview": "Your week in review: [2-3 warm sentences acknowledging their actual reflections, feelings, or progress this week]",
  "weNoticed": "We noticed: [2-3 sentences highlighting specific patterns, emotional trends, or habit shifts observed across their entries]",
  "thisTryTry": "This week, try: [1-2 gentle, concrete, actionable micro-steps tailored specifically to their themes and stressors]"
}

Write in second person ("you"). Pure JSON only without markdown or backticks.`;

  let aiText = {
    weekInReview: entryCount > 0
      ? `Your week in review: You took time to reflect with ${entryCount} journal reflection${entryCount > 1 ? 's' : ''} and an average mood of ${avgMood || 'steady'}/5, showing meaningful commitment to your emotional well-being.`
      : 'Your week in review: You\'ve taken a meaningful step by showing up and taking care of your wellness journey.',
    weNoticed: recurringTags.length > 0
      ? `We noticed: Key themes around ${recurringTags.join(' and ')} surfaced in your thoughts this week, reflecting important inner processing.`
      : (completionRate > 0
        ? `We noticed: You achieved a ${completionRate}% completion rate on your wellness habits, building steady consistency.`
        : 'We noticed: Taking small, gentle moments to pause each day can create steady clarity.'),
    thisTryTry: 'This week, try: Taking five slow, deep breaths when you feel tension, and jotting down one honest thought in your journal.',
  };

  try {
    const raw = await generateAICompletion({
      systemPrompt: 'You are the Zeni Longitudinal Insight Engine. You provide deeply personalized mental health insights in strictly valid JSON format without markdown code fences.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.5,
      maxTokens: 600,
    });

    if (raw) {
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        aiText = {
          weekInReview: parsed.weekInReview || aiText.weekInReview,
          weNoticed:    parsed.weNoticed    || aiText.weNoticed,
          thisTryTry:   parsed.thisTryTry   || aiText.thisTryTry,
        };
      }
    }
  } catch (err) {
    console.warn('[Insights] generateAICompletion warning:', err.message);
  }

  // ── 5. Surface relevant resource links ───────────────────────────────
  const tagQuery = recurringTags.length > 0
    ? { tags: { $in: recurringTags.map(t => new RegExp(t, 'i')) } }
    : {};
  const resources = await Resource.find(tagQuery).limit(3).select('_id title type url youtubeVideoId').lean();
  const resourceLinks = resources.map(r => ({
    id: r._id,
    title: r.title,
    type: r.type,
    url: r.youtubeVideoId
      ? `https://www.youtube.com/watch?v=${r.youtubeVideoId}`
      : (r.url || ''),
  }));

  // ── 6. Upsert WeeklyInsight ───────────────────────────────────────────
  const insight = await WeeklyInsight.findOneAndUpdate(
    { userId, weekOf },
    {
      moodSummary,
      goalSummary,
      sessionSummary,
      aiText,
      resourceLinks,
      generatedAt: new Date(),
    },
    { upsert: true, new: true }
  );

  return insight;
}

/* ── GET /api/insights/weekly — paginated insight history ─────────────── */
router.get('/weekly', async (req, res) => {
  try {
    const limit = Math.min(20, Number(req.query.limit) || 8);
    const page  = Math.max(1, Number(req.query.page) || 1);
    const skip  = (page - 1) * limit;

    const [insights, total] = await Promise.all([
      WeeklyInsight.find({ userId: req.user.id })
        .sort({ generatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      WeeklyInsight.countDocuments({ userId: req.user.id }),
    ]);

    res.json({ ok: true, insights, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error('[Insights] fetch error:', err.message);
    res.status(500).json({ error: 'Failed to fetch insights.' });
  }
});

/* ── POST /api/insights/weekly/generate — on-demand generation ────────── */
router.post('/weekly/generate', async (req, res) => {
  try {
    const insight = await generateInsightForUser(req.user.id);
    res.json({ ok: true, insight });
  } catch (err) {
    console.error('[Insights] generate error:', err.message);
    res.status(500).json({ error: 'Failed to generate insight.' });
  }
});

export default router;
