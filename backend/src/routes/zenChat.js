import { Router } from 'express';
import crypto from 'crypto';
import { requireAuth } from '../middleware/auth.js';
import { handleCreditReset, hasCredits, deductOneCredit } from '../middleware/planCheck.js';
import ZenSession from '../models/ZenSession.js';
import ZenMessage from '../models/ZenMessage.js';
import CrisisLog from '../models/CrisisLog.js';
import User from '../models/User.js';
import UserMemory from '../models/UserMemory.js';
import DailyMood from '../models/DailyMood.js';
import PulseHabit from '../models/PulseHabit.js';
import CadenceTask from '../models/CadenceTask.js';
import { generateAICompletion } from '../ai/aiProvider.js';
import { executeZeniPipeline } from '../ai/orchestrator.js';

const router = Router();

// ── ISO Week helper ────────────────────────────────────────────────────────────
function getISOWeekString(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

// ── Privacy helper ─────────────────────────────────────────────────────────────
function hashUserId(userId) {
  return crypto.createHash('sha256').update(String(userId)).digest('hex');
}

// ── Crisis keyword definitions ─────────────────────────────────────────────────
// Grouped by category. Text is lowercased before matching.
// Phrases chosen carefully — broad enough to catch real signals, narrow enough to
// avoid false positives on casual language.
const CRISIS_PATTERNS = [
  {
    category: 'suicide_ideation',
    phrases: [
      'end my life', 'ending my life', 'take my life', 'taking my life',
      'kill myself', 'killing myself', 'want to die', 'wants to die',
      'wish i was dead', 'wish i were dead', 'better off dead',
      'no reason to live', 'not worth living', 'don\'t want to be alive',
      'dont want to be alive', 'suicidal', 'suicide',
    ],
  },
  {
    category: 'self_harm',
    phrases: [
      'hurt myself', 'hurting myself', 'cut myself', 'cutting myself',
      'self harm', 'self-harm', 'selfharm', 'harming myself',
      'burn myself', 'burning myself', 'harm myself',
    ],
  },
  {
    category: 'severe_distress',
    phrases: [
      'can\'t go on', 'cant go on', 'cannot go on', 'can\'t take it anymore',
      'cant take it anymore', 'cannot take it anymore', 'give up on life',
      'giving up on life', 'have nothing to live for', 'has nothing to live for',
      'life is not worth', 'feel hopeless', 'feeling hopeless', 'no hope left',
      'lost all hope', 'completely hopeless',
    ],
  },
  {
    category: 'hindi_crisis',
    phrases: [
      'marna chahta', 'marna chahti', 'mar jaana chahta', 'mar jaana chahti',
      'jeena nahi', 'jina nahi', 'zindagi nahi chahiye', 'khud ko hurt karna',
      'khud ko cut karna', 'maut chahiye', 'khatam karna chahta', 'khatam karna chahti',
    ],
  },
];

/**
 * Checks whether a user message contains a crisis signal.
 * Returns { triggered: boolean, category?: string } — never throws.
 */
function checkCrisisKeywords(message) {
  if (!message || typeof message !== 'string') return { triggered: false };
  const lower = message.toLowerCase().trim();
  for (const group of CRISIS_PATTERNS) {
    for (const phrase of group.phrases) {
      if (lower.includes(phrase)) {
        return { triggered: true, category: group.category };
      }
    }
  }
  return { triggered: false };
}

// ── Per-user cooldown map (in-memory, resets on server restart) ────────────────
// Prevents log spam if user repeatedly sends crisis messages in quick succession.
const CRISIS_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
const lastCrisisTime = new Map(); // userId -> timestamp

/**
 * POST /api/zen-chat
 * Handles a Zeni AI reply and persists messages to MongoDB.
 *
 * Body: { messages: [{role, content}], sessionId?: string }
 * Returns: { reply, sessionId }
 *
 * Session lifecycle:
 *   - No sessionId → creates a new ZenSession automatically
 *   - sessionId provided → appends to existing session
 *   - DB writes are fire-and-forget (never delay the AI response)
 *
 * Crisis flow:
 *   - Latest user message is scanned BEFORE the Groq call
 *   - If a crisis keyword is detected: skip Groq, return crisis type response
 *   - Log is stored anonymized (hashed userId + phrase category + ISO week)
 *   - 10-minute per-user cooldown prevents log flooding
 */
router.post('/', requireAuth, async (req, res) => {
  const { messages, sessionId: incomingSessionId } = req.body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array required' });
  }

  // Load user and run IST-based credit reset / subscription expiry
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  await handleCreditReset(user);

  // ── Detect whether this is a "welcome" call (no user message yet) ──────
  // Zeni's opening greeting is NOT counted — only real user→AI exchanges count.
  const latestUserMsg = [...messages].reverse().find(m => m.role === 'user');
  const isWelcomeCall = !latestUserMsg;

  // Check credits only when the user has actually sent a message
  if (!isWelcomeCall && !hasCredits(user)) {
    return res.status(403).json({
      error: 'You have run out of AI Chat credits for this week. Please upgrade your plan.',
      creditsLeft: 0,
    });
  }

  const mlApiUrl = process.env.ZENI_ML_API_URL;
  const mlApiKey = process.env.ZENI_ML_API_KEY || '';
  const hasDirectAI = process.env.GROQ_API_KEY || process.env.AI_API_KEY || process.env.GEMINI_API_KEY;

  if (!mlApiUrl && !hasDirectAI) {
    return res.status(503).json({ error: 'AI service not configured. Please set GROQ_API_KEY, GEMINI_API_KEY, or ZENI_ML_API_URL in .env.' });
  }

  // ── Resolve / create session ────────────────────────────────────────────
  let sessionId = incomingSessionId || null;
  let session = null;

  try {
    if (sessionId) {
      session = await ZenSession.findOne({ _id: sessionId, userId: req.user.id });
    }

    if (!session) {
      const firstUserMsg = messages.find(m => m.role === 'user');
      const title = firstUserMsg
        ? firstUserMsg.content.slice(0, 70).replace(/\n/g, ' ')
        : 'New Conversation';
      session = await ZenSession.create({ userId: req.user.id, title });
      sessionId = session._id.toString();
    }
  } catch (dbErr) {
    console.error('[ZenChat] Session resolve error:', dbErr.message);
  }

  // ── Persist user's latest message (fire-and-forget) ─────────────────────
  if (session && latestUserMsg) {
    ZenMessage.create({
      sessionId: session._id,
      role: 'user',
      content: latestUserMsg.content,
    }).catch(e => console.error('[ZenChat] Save user msg error:', e.message));
  }

  // ── 🚨 CRISIS KEYWORD SCAN (runs BEFORE any Groq call) ──────────────────
  if (latestUserMsg) {
    const { triggered, category } = checkCrisisKeywords(latestUserMsg.content);

    if (triggered) {
      const userId = req.user.id;
      const now = Date.now();
      const lastTime = lastCrisisTime.get(userId) || 0;
      const inCooldown = (now - lastTime) < CRISIS_COOLDOWN_MS;

      if (!inCooldown) {
        // Update cooldown timestamp
        lastCrisisTime.set(userId, now);

        // Persist anonymized log (fire-and-forget — never blocks response)
        CrisisLog.create({
          userHash: hashUserId(userId),
          phraseCategory: category,
          isoWeek: getISOWeekString(),
        }).catch(e => console.error('[ZenChat] Crisis log error:', e.message));
      }

      // Build a warm, non-alarmist empathy response
      const crisisReply = `I hear you, and what you're feeling right now is real and valid. I'm really glad you're talking to me. You don't have to carry this alone — reaching out like this takes real courage. Can you tell me a little more about what's been happening for you?\n\n[ACTION:CRISIS]`;

      // Save assistant crisis reply (fire-and-forget)
      if (session) {
        Promise.all([
          ZenMessage.create({
            sessionId: session._id,
            role: 'assistant',
            content: crisisReply,
            action: 'CRISIS',
          }),
          ZenSession.findByIdAndUpdate(session._id, { $inc: { messageCount: 2 } }),
        ]).catch(e => console.error('[ZenChat] Save crisis msg error:', e.message));
      }

      return res.json({ reply: crisisReply, sessionId });
    }
  }

  // Welcome call (no user message yet) — nothing for the orchestrator to respond to.
  if (isWelcomeCall) {
    const greeting = "Hey, I'm Zeni  I'm here for you — no judgment, just support. How are you feeling today?";
    return res.json({ reply: greeting, sessionId });
  }

  // ── Call the Modular 18-Engine Zeni Orchestrator ─────────────────────────
  const conversationHistory = messages.slice(0, -1).map(({ role, content }) => ({ role, content }));

  try {
    const { reply, action: detectedAction } = await executeZeniPipeline({
      userId: req.user.id,
      sessionId,
      message: latestUserMsg.content,
      history: conversationHistory,
      mlApiUrl,
      mlApiKey,
    });

    // ── Persist assistant reply (fire-and-forget) ─────────────────────────
    if (session) {
      Promise.all([
        ZenMessage.create({
          sessionId: session._id,
          role: 'assistant',
          content: reply,
          action: detectedAction,
        }),
        ZenSession.findByIdAndUpdate(session._id, {
          $inc: { messageCount: 2 }, // user + assistant
          $set: { updatedAt: new Date() }, // bump timestamp so resumed old chat becomes today
        }),
      ]).catch(e => console.error('[ZenChat] Save assistant msg error:', e.message));
    }

    // Deduct one credit — only for real user messages, never for the welcome call.
    // Platinum and unlimited (-1) sentinel are handled inside deductOneCredit.
    if (!isWelcomeCall) {
      await deductOneCredit(user);
    }

    // Attach remaining credits in response so the frontend can update its counter
    const updatedCredits = user.subscriptionTier === 'platinum'
      ? null   // null = unlimited; frontend should show ∞
      : Math.max(0, (user.aiWeeklyCredits || 0) - (isWelcomeCall ? 0 : 1));

    return res.json({ reply, sessionId, creditsLeft: updatedCredits });
  } catch (err) {
    console.error('[ZenChat] Pipeline Error:', err);

    if (err.name === 'AbortError') {
      return res.status(504).json({ error: 'AI service took too long to respond. Please try again.' });
    }

    return res.status(500).json({ error: err.message || 'Failed to connect to AI service.' });
  }
});

// ── GET /api/zen-chat/proactive-greeting ─────────────────────────────────────
// Inspects user memory, events, hobbies, habits, and recent mood to generate a warm,
// context-aware, hyper-personalized conversational opener instead of a static greeting.
router.get('/proactive-greeting', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);

    // Fetch memory items, latest mood, active habits, and recent tasks
    const [memories, latestMood, habits, tasks] = await Promise.all([
      UserMemory.find({ userId }).sort({ timestamp: -1 }).limit(25).lean().catch(() => []),
      DailyMood.findOne({ userId }).sort({ createdAt: -1 }).lean().catch(() => null),
      PulseHabit.find({ userId }).limit(5).lean().catch(() => []),
      CadenceTask.find({ userId, state: { $ne: 'cancelled' } }).sort({ updatedAt: -1 }).limit(5).lean().catch(() => []),
    ]);

    // Distinguish events vs facts vs hobbies
    const events = memories.filter(m => m.type === 'event' || m.category === 'career' || m.category === 'milestone');
    const hobbies = memories.filter(m => m.category === 'hobby' || m.key.includes('hobby') || m.key.includes('sport') || m.key.includes('play'));
    const generalFacts = memories.filter(m => m.type === 'fact' && m.category !== 'hobby');

    // Context summary string for the prompt
    let contextParts = [];
    if (events.length > 0) {
      contextParts.push(`Key events/drives/interviews: ${events.map(e => `${e.key}: ${e.value} (${e.day || e.date || ''})`).join('; ')}`);
    }
    if (hobbies.length > 0) {
      contextParts.push(`Hobbies & interests: ${hobbies.map(h => `${h.key}: ${h.value}`).join('; ')}`);
    }
    if (generalFacts.length > 0) {
      contextParts.push(`Facts known about user: ${generalFacts.slice(0, 4).map(f => `${f.key}: ${f.value}`).join('; ')}`);
    }
    if (latestMood) {
      contextParts.push(`Most recent mood check-in: Score ${latestMood.score}/10${latestMood.note ? ` ("${latestMood.note}")` : ''} on ${latestMood.day || ''}`);
    }
    if (habits.length > 0) {
      contextParts.push(`Habits tracking: ${habits.map(h => h.title).join(', ')}`);
    }
    if (tasks.length > 0) {
      contextParts.push(`Recent active tasks: ${tasks.map(t => t.title).join(', ')}`);
    }

    // Compute Indian Standard Time (IST = UTC + 5 hours 30 mins)
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const istDate = new Date(now.getTime() + istOffsetMs);
    const istHour = istDate.getUTCHours();
    const istMinutes = istDate.getUTCMinutes();
    const istTimeStr = `${String(istHour).padStart(2, '0')}:${String(istMinutes).padStart(2, '0')}`;

    // Precise Indian time-of-day classification
    // 00:00 - 04:59 -> late night
    // 05:00 - 11:59 -> morning
    // 12:00 - 16:59 -> afternoon
    // 17:00 - 20:59 -> evening
    // 21:00 - 23:59 -> night
    let timeOfDay = 'morning';
    let timeGreeting = 'Good morning';

    if (istHour >= 0 && istHour < 5) {
      timeOfDay = 'late night';
      timeGreeting = 'Hey there, late owl';
    } else if (istHour >= 5 && istHour < 12) {
      timeOfDay = 'morning';
      timeGreeting = 'Good morning';
    } else if (istHour >= 12 && istHour < 17) {
      timeOfDay = 'afternoon';
      timeGreeting = 'Good afternoon';
    } else if (istHour >= 17 && istHour < 21) {
      timeOfDay = 'evening';
      timeGreeting = 'Good evening';
    } else {
      timeOfDay = 'night';
      timeGreeting = 'Good evening';
    }

    // If we have AI available and context exists, generate a hyper-personalized opener
    if (contextParts.length > 0 && (process.env.GROQ_API_KEY || process.env.AI_API_KEY || process.env.GEMINI_API_KEY)) {
      try {
        const systemPrompt = `You are Zeni, an empathic, intelligent, and warm AI companion at ZenMind.
Current Indian Standard Time (IST): ${istTimeStr} (${timeOfDay}).
CRITICAL TIME INSTRUCTION: The user is chatting in Indian Standard Time (${istTimeStr}). If it is late night (${timeOfDay}), NEVER say "Good morning". Acknowledge the quiet late night/evening appropriately.
The user just opened the chat. Instead of a generic greeting, initiate the conversation proactively using their personal context:
- If they had a placement drive, interview, or important event recently or today, ask how it went, what they experienced, or offer encouragement and a safe space to debrief mistakes/learnings.
- If no recent event, connect with their passion/hobby (e.g. "Did you get time for basketball today?").
- If their last mood was low or high, gently reference how they've been feeling.
Keep your response concise (2-3 sentences max), conversational, caring, and encouraging. Never sound like a robotic notification. Ask one genuine question to invite them into conversation.`;

        const userPrompt = `User Context:\n${contextParts.join('\n')}\n\nInitiate the conversation with a natural greeting and check-in:`;

        const greeting = await generateAICompletion({
          systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
          temperature: 0.7,
          maxTokens: 140,
        });

        if (greeting && greeting.trim().length > 10) {
          return res.json({ greeting: greeting.trim(), source: 'ai_context' });
        }
      } catch (aiErr) {
        console.warn('[ZenChat] AI proactive greeting failed, falling back to rule-based:', aiErr.message);
      }
    }

    // Rule-based dynamic fallback based on context
    if (events.length > 0) {
      const ev = events[0];
      return res.json({
        greeting: `Hey! I was thinking about your ${ev.key.replace(/_/g, ' ')} (${ev.value}). How did everything go, and how are you feeling about it?`,
        source: 'event_context',
      });
    }

    if (hobbies.length > 0) {
      const hb = hobbies[0];
      const hobbyName = hb.value || hb.key;
      const hobbySalutation = timeOfDay === 'late night' ? 'Late night check-in' : timeGreeting;
      return res.json({
        greeting: `${hobbySalutation}! Did you get any time to play or enjoy ${hobbyName} today? How has your day been treating you?`,
        source: 'hobby_context',
      });
    }

    if (latestMood) {
      if (latestMood.score <= 4) {
        return res.json({
          greeting: `Hey, I remember your last check-in felt a bit heavy (${latestMood.score}/10). I'm right here with you — how are things feeling right now?`,
          source: 'mood_context',
        });
      } else if (latestMood.score >= 8) {
        return res.json({
          greeting: `Hey! You were in great spirits during your last check-in. How has today been going for you?`,
          source: 'mood_context',
        });
      }
    }

    // Default time-of-day dynamic greeting
    let defaultGreetings = [];
    if (timeOfDay === 'late night') {
      defaultGreetings = [
        `Hey there. It's late in the quiet hours of the night. What's keeping you awake or on your mind?`,
        `Hi. Late night thoughts can sometimes feel a bit loud. Take a slow breath — I'm right here with you.`,
        `Peaceful late night to you. How are you feeling tonight, and what's on your mind?`,
      ];
    } else {
      defaultGreetings = [
        `${timeGreeting}! I'm right here with you. What's taking up the most space in your mind right now?`,
        `Hey there. Welcome back to your safe space. How has your ${timeOfDay} been going so far?`,
        `Hi! Take a gentle breath. What would feel most supportive to talk through right now?`,
      ];
    }
    const picked = defaultGreetings[Math.floor(Math.random() * defaultGreetings.length)];
    return res.json({ greeting: picked, source: 'dynamic_default' });
  } catch (err) {
    console.error('[ZenChat] proactive-greeting error:', err);
    return res.json({
      greeting: "Hey, welcome back. I'm right here with you. What's on your mind tonight?",
      source: 'fallback',
    });
  }
});

// ── GET /api/zen-chat/explore-topics ─────────────────────────────────────────
// Generates 15-20 diverse, fresh, non-repeating wellness topics for the Sanctuary Grid.
// Supports ?exclude=... or ?round=N to guarantee new angles on every open/refresh.
router.get('/explore-topics', requireAuth, async (req, res) => {
  try {
    const round = parseInt(req.query.round, 10) || Date.now();
    const excludeTitles = (req.query.exclude || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

    // Curated pool of 36 high-impact wellness themes across categories to ensure instant variety
    const TOPIC_POOL = [
      {
        id: 't_imposter',
        category: 'Confidence & Growth',
        tag: 'Self-Doubt',
        title: 'Overcoming Imposter Syndrome in Competitive Spaces',
        teaser: 'When everyone around you seems to have it figured out, your inner critic gets loud. Untangle self-doubt from reality.',
        accent: '#0d5d3a',
        starterPrompt: "I often feel like an imposter and that everyone else is far ahead of me. Can we talk about how to deal with this?",
      },
      {
        id: 't_placement',
        category: 'Academic & Career',
        tag: 'Interview Prep',
        title: 'Bouncing Back Stronger After a Tough Placement Drive',
        teaser: 'Rejections sting, but they are data, not a verdict on your worth. Let’s dissect learnings without self-blame.',
        accent: '#d97706',
        starterPrompt: "I had a rough placement drive and feeling down about rejections. Can you help me process it and prepare better next time?",
      },
      {
        id: 't_dopamine',
        category: 'Focus & Habits',
        tag: 'Digital Detox',
        title: 'Breaking the 3-Hour Revenge Bedtime Procrastination Loop',
        teaser: 'Trading sleep for mindless scrolling is your brain craving autonomy. Here is how to reclaim genuine rest tonight.',
        accent: '#2563eb',
        starterPrompt: "I keep staying up late scrolling on my phone even when I know I need sleep. Why do I do this and how can I break it?",
      },
      {
        id: 't_boundary',
        category: 'Relationships',
        tag: 'People-Pleasing',
        title: 'The Art of Saying "No" Without Crippling Guilt',
        teaser: 'Every time you say yes to someone else when you want to say no, you say no to yourself. Practice peaceful boundary setting.',
        accent: '#7c3aed',
        starterPrompt: "I have a big problem with people-pleasing and feeling guilty whenever I say no. How can I set healthier boundaries?",
      },
      {
        id: 't_overthinking',
        category: 'Mental Clarity',
        tag: 'Anxiety Spiral',
        title: 'Halting the 2:00 AM Catastrophizing Spiral',
        teaser: 'When your mind treats imaginary worst-case scenarios as imminent threats, grounded cognitive reframing restores calm.',
        accent: '#059669',
        starterPrompt: "My mind keeps spinning into worst-case scenarios about my future and career. Can you teach me how to ground myself?",
      },
      {
        id: 't_burnout',
        category: 'Energy & Health',
        tag: 'Recovery',
        title: 'Subtle Signs of Burnout You Might Be Ignoring',
        teaser: 'Exhaustion isn’t just physical; emotional detachment and irritability are loud warning bells. Rebuild your baseline.',
        accent: '#dc2626',
        starterPrompt: "I've been feeling emotionally drained and completely unmotivated lately. How do I know if I'm burned out and what should I do?",
      },
      {
        id: 't_perfection',
        category: 'Confidence & Growth',
        tag: 'High Standards',
        title: 'When High Standards Turn Into Paralyzing Perfectionism',
        teaser: 'Perfectionism isn’t striving for excellence—it’s fear of judgment in disguise. Learn how "good enough" unlocks momentum.',
        accent: '#0891b2',
        starterPrompt: "I procrastinate because I feel whatever I do won't be good enough. Can we discuss overcoming perfectionism?",
      },
      {
        id: 't_loneliness',
        category: 'Emotional Balance',
        tag: 'Connection',
        title: 'Navigating Deep Loneliness in a Hyper-Connected World',
        teaser: 'You can have hundreds of contacts and still feel unseen. Explore how to cultivate authentic, nourishing human connection.',
        accent: '#4f46e5',
        starterPrompt: "Even though I'm surrounded by classmates or social media, I feel deeply alone. Can we talk through this?",
      },
      {
        id: 't_discipline',
        category: 'Focus & Habits',
        tag: 'Consistency',
        title: 'Discipline Over Motivation: Showing Up on Low-Energy Days',
        teaser: 'Motivation is a fickle visitor. Building micro-routines ensures progress even when your enthusiasm is at zero.',
        accent: '#15803d',
        starterPrompt: "I struggle with consistency when my motivation drops. What are practical ways to show up even on low-energy days?",
      },
      {
        id: 't_comparison',
        category: 'Mental Clarity',
        tag: 'Perspective',
        title: 'Breaking Free From the Peer Comparison Trap',
        teaser: 'Comparing your messy behind-the-scenes to someone else’s polished highlight reel robs you of your own timeline.',
        accent: '#9333ea',
        starterPrompt: "Seeing everyone else achieve milestones on LinkedIn and Instagram makes me feel inadequate. How do I stop comparing myself?",
      },
      {
        id: 't_anger',
        category: 'Emotional Balance',
        tag: 'Emotional Regulation',
        title: 'Listening to Anger: What Your Frustration Is Trying to Protect',
        teaser: 'Anger is not a flawed emotion—it is an energetic signal that a boundary has been crossed or a value violated.',
        accent: '#ea580c',
        starterPrompt: "I've been feeling a lot of suppressed irritation and anger recently. How can I express and process it constructively?",
      },
      {
        id: 't_reset',
        category: 'Self-Care & Renewal',
        tag: 'Mini Reset',
        title: 'A 10-Minute Mental Declutter for an Overstimulated Brain',
        teaser: 'Sensory overload fragments your attention. Clear cognitive tabs with a quick, structured mental reset ritual.',
        accent: '#0d5d3a',
        starterPrompt: "My brain feels like it has 50 tabs open and I can't focus on anything. Guide me through a mental declutter.",
      },
      {
        id: 't_breakup',
        category: 'Emotional Balance',
        tag: 'Healing',
        title: 'Healing Through Grief, Heartbreak, and Sudden Change',
        teaser: 'Letting go of what could have been takes tremendous courage. Process the grief without losing yourself.',
        accent: '#e11d48',
        starterPrompt: "I'm having a hard time dealing with a recent heartbreak and feeling stuck in the past. Can we talk about healing?",
      },
      {
        id: 't_socialanxiety',
        category: 'Confidence & Growth',
        tag: 'Social Ease',
        title: 'Quieting the Voice of Social Anxiety in Group Situations',
        teaser: 'The spotlight effect makes us believe everyone is scrutinizing us. In reality, everyone is worried about themselves.',
        accent: '#4338ca',
        starterPrompt: "I get very anxious in group conversations or networking events. How can I feel more at ease in social settings?",
      },
      {
        id: 't_finance',
        category: 'Life Skills',
        tag: 'Financial Stress',
        title: 'Tackling Money Anxiety and Building Financial Peace of Mind',
        teaser: 'Financial worry occupies immense mental bandwidth. Replace panic with clear, stepwise visibility.',
        accent: '#047857',
        starterPrompt: "I have persistent stress about money and future financial stability. How can I manage this anxiety healthily?",
      },
      {
        id: 't_morning',
        category: 'Self-Care & Renewal',
        tag: 'Morning Ritual',
        title: 'Crafting a Calming Morning Routine That Doesn’t Feel Like a Chore',
        teaser: 'You don’t need a 2-hour influencer regimen. 15 minutes of calm intention can completely transform your day.',
        accent: '#b45309',
        starterPrompt: "My mornings always feel rushed and stressful. How can I design a realistic, grounding morning routine?",
      },
      {
        id: 't_hobby',
        category: 'Joy & Play',
        tag: 'Recharging',
        title: 'Rediscovering Hobbies Without Making Them Productive',
        teaser: 'Not every activity needs to be monetized or optimized. Pure play and creative release are essential for mental vitality.',
        accent: '#0284c7',
        starterPrompt: "I feel guilty whenever I'm not being productive, even during free time. How do I rediscover simple hobbies and joy?",
      },
      {
        id: 't_selfcompassion',
        category: 'Confidence & Growth',
        tag: 'Self-Talk',
        title: 'Speaking to Yourself Like Someone You Truly Love',
        teaser: 'Would you ever talk to your best friend the way you talk to yourself in private? Rewire harsh internal dialogue.',
        accent: '#c026d3',
        starterPrompt: "My internal monologue is really harsh and critical when I make mistakes. How can I build authentic self-compassion?",
      },
    ];

    // Try generating fresh topics via AI if available, seeded with round number
    if (process.env.GROQ_API_KEY || process.env.AI_API_KEY || process.env.GEMINI_API_KEY) {
      try {
        const aiPrompt = `Generate a JSON list of 16 fresh, engaging, non-clinical mental wellness and personal growth discussion topics for an AI wellness companion app.
Focus strictly on: emotional balance, focus, overcoming self-doubt, academic/career pressure, healthy habits, relationships, and mindfulness.
Do NOT use news, politics, or medical diagnoses.
Seed/Round: ${round}.
Avoid repeating these recently seen titles: ${excludeTitles.slice(0, 10).join(', ')}.

Respond ONLY with a valid JSON array of objects with this exact structure:
[
  {
    "id": "t_unique_id",
    "category": "Category Name",
    "tag": "Short Tag",
    "title": "Engaging Topic Title",
    "teaser": "1-2 sentence compelling teaser text that invites reflection.",
    "accent": "#0d5d3a",
    "starterPrompt": "A natural first sentence from the user to start talking about this with Zeni."
  }
]`;

        const raw = await generateAICompletion({
          systemPrompt: 'You are an expert mental wellness curator. Return only valid JSON without markdown wrapping or commentary.',
          messages: [{ role: 'user', content: aiPrompt }],
          temperature: 0.85,
          maxTokens: 1200,
        });

        if (raw) {
          const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
          const parsed = JSON.parse(cleaned);
          if (Array.isArray(parsed) && parsed.length >= 10) {
            return res.json({ topics: parsed, count: parsed.length, source: 'ai_dynamic' });
          }
        }
      } catch (aiErr) {
        console.warn('[ZenChat] AI explore-topics generation failed, using dynamic shuffled pool:', aiErr.message);
      }
    }

    // Dynamic pool rotation: filter out recently excluded titles, shuffle and return 16 items
    let filtered = TOPIC_POOL.filter(t => !excludeTitles.includes(t.title.toLowerCase()));
    if (filtered.length < 12) filtered = [...TOPIC_POOL];

    // Deterministic or pseudo-random shuffle using round
    const shuffled = [...filtered].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, 16);

    return res.json({ topics: selected, count: selected.length, source: 'curated_pool' });
  } catch (err) {
    console.error('[ZenChat] explore-topics error:', err);
    return res.status(500).json({ error: 'Failed to fetch topics' });
  }
});

export default router;

