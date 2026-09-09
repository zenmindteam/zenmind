import DailyMood from '../models/DailyMood.js';
import JournalEntry from '../models/JournalEntry.js';
import Story from '../models/Story.js';
import { Circle } from '../models/Circle.js';
import { Therapist } from '../models/Therapist.js';
import WellnessGoal from '../models/WellnessGoal.js';
import WeeklyInsight from '../models/WeeklyInsight.js';
import CadenceTask from '../models/CadenceTask.js';
import PulseHabit from '../models/PulseHabit.js';

/**
 * Context Adapters — safely fetch domain data for Zeni AI prompts.
 * All field names match the actual Mongoose schemas.
 */

/**
 * 1. Mood Context Adapter
 * DailyMood schema: userId, score (1-10), note, day (String 'YYYY-MM-DD')
 */
export async function getMoodContext(userId, limit = 5) {
  if (!userId) return null;
  try {
    const moods = await DailyMood.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    if (!moods || moods.length === 0) return null;

    return moods.map(m => ({
      score: m.score,
      note: m.note ? m.note.slice(0, 100) : '',
      day: m.day || '',
    }));
  } catch (err) {
    console.error('[MoodAdapter] Error:', err.message);
    return null;
  }
}

/**
 * 2. Journal Insight Adapter
 * JournalEntry schema: userId, content, moodScore (1-5), moodLabel, aiTone, aiTags[], aiSummary, day
 */
export async function getJournalContext(userId, limit = 5) {
  if (!userId) return null;
  try {
    const entries = await JournalEntry.find({ userId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('content moodScore moodLabel aiTags aiSummary day createdAt')
      .lean();

    if (!entries || entries.length === 0) return null;

    return entries.map(e => ({
      entry: e.content ? e.content.slice(0, 180) : '',
      moodScore: e.moodScore,
      moodLabel: e.moodLabel,
      tags: e.aiTags || [],
      summary: e.aiSummary ? e.aiSummary.slice(0, 150) : '',
      day: e.day || '',
      date: e.createdAt ? new Date(e.createdAt).toLocaleDateString('en-IN') : '',
    }));
  } catch (err) {
    console.error('[JournalAdapter] Error:', err.message);
    return null;
  }
}

/**
 * 3. Story Adapter
 * Story schema: story (String 30-600), author, rating, category, userId, isApproved, likes, likedBy
 */
export async function getRelevantStories(category, limit = 2) {
  try {
    const query = { isApproved: true };
    if (category && category !== 'other') {
      query.category = category;
    }

    const stories = await Story.find(query)
      .sort({ likes: -1, createdAt: -1 })
      .limit(limit)
      .select('story author category likes')
      .lean();

    if (!stories || stories.length === 0) return [];

    return stories.map(s => ({
      story: s.story ? s.story.slice(0, 250) : '',
      category: s.category,
      author: s.author || 'Anonymous Peer',
    }));
  } catch (err) {
    console.error('[StoryAdapter] Error:', err.message);
    return [];
  }
}

/**
 * 4. Peer Circle Adapter
 * Circle schema: name, description, category, icon, memberCount, messageCount, isActive
 */
export async function getRelevantCircles(category, limit = 2) {
  try {
    const query = { isActive: true };
    if (category && category !== 'other') {
      query.category = category;
    }

    const circles = await Circle.find(query)
      .sort({ memberCount: -1 })
      .limit(limit)
      .select('name description category memberCount')
      .lean();

    if (!circles || circles.length === 0) return [];

    return circles.map(c => ({
      name: c.name,
      description: c.description,
      category: c.category,
      members: c.memberCount || 0,
    }));
  } catch (err) {
    console.error('[CircleAdapter] Error:', err.message);
    return [];
  }
}

/**
 * 5. Therapist Adapter
 * Therapist schema: name, specialization, experience, education, sessionCost, isSuspended, languages[]
 */
export async function getAvailableTherapists(limit = 2) {
  try {
    const therapists = await Therapist.find({ isSuspended: false })
      .sort({ experience: -1 })
      .limit(limit)
      .select('name specialization experience sessionCost languages')
      .lean();

    if (!therapists || therapists.length === 0) return [];

    return therapists.map(t => ({
      name: t.name,
      specialization: t.specialization,
      experience: t.experience,
      cost: t.sessionCost,
      languages: t.languages || [],
    }));
  } catch (err) {
    console.error('[TherapistAdapter] Error:', err.message);
    return [];
  }
}

/**
 * 6. Wellness & Goals Adapter
 * WellnessGoal schema: userId, title, category, frequency, targetDays, totalCompleted, currentStreak, isActive, isArchived
 */
export async function getActiveWellnessGoals(userId, limit = 3) {
  if (!userId) return [];
  try {
    const goals = await WellnessGoal.find({ userId, isActive: true, isArchived: false })
      .limit(limit)
      .select('title category targetDays totalCompleted currentStreak frequency')
      .lean();

    if (!goals || goals.length === 0) return [];

    return goals.map(g => ({
      title: g.title,
      category: g.category,
      frequency: g.frequency,
      progress: g.targetDays > 0 ? `${Math.round((g.totalCompleted / g.targetDays) * 100)}%` : '0%',
      streak: g.currentStreak || 0,
    }));
  } catch (err) {
    console.error('[WellnessAdapter] Error:', err.message);
    return [];
  }
}

/**
 * 7. Longitudinal Insight Adapter
 * WeeklyInsight schema: userId, weekOf, moodSummary{avgMood,entryCount,dominantTone,recurringTags},
 *   goalSummary, sessionSummary, aiText{weekInReview,weNoticed,thisTryTry}, generatedAt
 */
export async function getRecentInsight(userId) {
  if (!userId) return null;
  try {
    const insight = await WeeklyInsight.findOne({ userId })
      .sort({ generatedAt: -1 })
      .select('weekOf moodSummary goalSummary aiText')
      .lean();

    if (!insight) return null;

    return {
      weekOf: insight.weekOf,
      avgMood: insight.moodSummary?.avgMood,
      dominantTone: insight.moodSummary?.dominantTone,
      weekInReview: insight.aiText?.weekInReview || '',
      weNoticed: insight.aiText?.weNoticed || '',
      goalCompletionRate: insight.goalSummary?.completionRate,
    };
  } catch (err) {
    console.error('[InsightAdapter] Error:', err.message);
    return null;
  }
}

/**
 * 8. Cadence Context Adapter
 * CadenceTask schema: userId, title, state, priority, estimatedMinutes, actualMinutes, firstStep, scheduledDate, projectName, completedAt
 */
export async function getCadenceContext(userId, limit = 6, searchKeyword = '') {
  if (!userId) return { completedTasks: [], activeTasks: [] };
  try {
    const filter = { userId };
    if (searchKeyword && typeof searchKeyword === 'string') {
      const cleanKw = searchKeyword.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (cleanKw.length > 0) {
        filter.$or = [
          { title: { $regex: cleanKw, $options: 'i' } },
          { notes: { $regex: cleanKw, $options: 'i' } },
          { projectName: { $regex: cleanKw, $options: 'i' } },
        ];
      }
    }

    const [completedTasks, activeTasks] = await Promise.all([
      CadenceTask.find({ userId, state: 'done' })
        .sort({ completedAt: -1, updatedAt: -1 })
        .limit(limit)
        .select('title projectName estimatedMinutes actualMinutes completedAt steps')
        .lean(),
      CadenceTask.find(filter)
        .sort({ updatedAt: -1 })
        .limit(limit)
        .select('title state priority estimatedMinutes projectName')
        .lean(),
    ]);

    return {
      completedTasks: (completedTasks || []).map(t => ({
        title: t.title,
        project: t.projectName || 'General',
        duration: t.actualMinutes || t.estimatedMinutes || 25,
        completedDate: t.completedAt ? new Date(t.completedAt).toLocaleDateString('en-IN') : '',
      })),
      activeTasks: (activeTasks || []).map(t => ({
        title: t.title,
        state: t.state,
        project: t.projectName || 'General',
        priority: t.priority === 1 ? 'Top Priority' : t.priority === 2 ? 'Medium' : 'Low',
      })),
    };
  } catch (err) {
    console.error('[CadenceAdapter] Error:', err.message);
    return { completedTasks: [], activeTasks: [] };
  }
}

/**
 * 9. Pulse Context Adapter
 * PulseHabit schema: userId, title, category, measurementType, targetValue, minimumValue, unit, currentStreak, bestStreak, status
 */
export async function getPulseContext(userId, limit = 6) {
  if (!userId) return [];
  try {
    const habits = await PulseHabit.find({ userId, status: { $ne: 'archived' } })
      .sort({ currentStreak: -1, updatedAt: -1 })
      .limit(limit)
      .select('title category currentStreak bestStreak targetValue minimumValue unit preferredTime')
      .lean();

    if (!habits || habits.length === 0) return [];

    return habits.map(h => ({
      title: h.title,
      category: h.category,
      currentStreak: h.currentStreak || 0,
      bestStreak: h.bestStreak || 0,
      target: `${h.targetValue} ${h.unit || ''}`.trim(),
      minimumBaseline: `${h.minimumValue} ${h.unit || ''}`.trim(),
      timeOfDay: h.preferredTime || 'Anytime',
    }));
  } catch (err) {
    console.error('[PulseAdapter] Error:', err.message);
    return [];
  }
}

