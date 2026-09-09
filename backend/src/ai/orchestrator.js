import { getPrompt, ENGINE_KEYS } from './promptRegistry.js';
import {
  getMoodContext,
  getJournalContext,
  getRelevantStories,
  getRelevantCircles,
  getAvailableTherapists,
  getActiveWellnessGoals,
  getRecentInsight,
  getCadenceContext,
  getPulseContext,
} from './contextAdapters.js';
import { generateAICompletion } from './aiProvider.js';
import { extractAndSaveMemories, loadUserMemoryString } from './memoryExtractor.js';

/**
 * ── Zeni Direct Groq / Gemini 18-Engine Orchestrator ─────────────────────────
 * Direct AI generation strictly using GROQ_API_KEY / AI_API_KEY.
 * ZERO Kaggle, ZERO external tunnels.
 * Now includes: persistent user memory, AI story generation, fixed context adapters.
 */

/**
 * Deterministic fast safety assessment before full model execution.
 */
function evaluateImmediateRisk(userMessage) {
  if (!userMessage || typeof userMessage !== 'string') return { isCrisis: false };
  const lower = userMessage.toLowerCase().trim();

  const CRISIS_TERMS = [
    'end my life', 'take my life', 'kill myself', 'killing myself', 'want to die',
    'wish i was dead', 'better off dead', 'suicide', 'suicidal', 'cut myself',
    'self harm', 'self-harm', 'giving up on life', 'marna chahta', 'mar jaana',
    'khatam karna chahta', 'khud ko hurt'
  ];

  for (const term of CRISIS_TERMS) {
    if (lower.includes(term)) {
      return { isCrisis: true, matchedTerm: term };
    }
  }

  return { isCrisis: false };
}

/**
 * Fast Intent & Emotion Classifier to determine which specialized engines to activate.
 */
function classifyIntentAndState(userMessage, history = []) {
  const text = (userMessage || '').toLowerCase();
  const enginesToActivate = new Set(['CORE', 'RESPONSE_GEN']);

  let detectedIntent = 'EXPLORATION';
  let suggestedAction = null;
  let storyState = '';

  // 1. Check for Coping Need
  if (text.includes('panic') || text.includes('anxious') || text.includes('can\'t breathe') || 
      text.includes('overwhelmed') || text.includes('calm down') || text.includes('stress')) {
    enginesToActivate.add('COPING_STRATEGY');
    detectedIntent = 'COPING';
  }

  // 2. Check for Story Requests or /story Slash Command
  const isDirectStoryCommand = text.startsWith('/story') || text.includes('/story');
  const isRequestingStoryContent = isDirectStoryCommand ||
    text.includes('tell me the story') || 
    text.includes('tell me a story') ||
    text.includes('give me a story') ||
    (text.includes('yes') && (text.includes('story') || text.includes('please'))) ||
    text === 'yes, please' || text.includes('share the story') || text.includes('hear the story');

  if (isDirectStoryCommand) {
    storyState = text.replace(/^\/story\s*/i, '').trim();
  }

  if (isRequestingStoryContent) {
    enginesToActivate.add('USER_STORY');
    suggestedAction = 'POST_STORY';
    detectedIntent = 'STORY_OVERCOME';
  } else if (text.includes('alone') || text.includes('anyone else') || text.includes('story') || 
      text.includes('relatable') || text.includes('experiences') || text.includes('others feel') ||
      text.includes('someone like me') || text.includes('inspirational') || text.includes('inspire') ||
      text.includes('/demo story') || text.includes('show story')) {
    enginesToActivate.add('USER_STORY');
    suggestedAction = 'STORY_BUTTONS';
  }

  // 3. Check for Peer Support / Circles
  if (text.includes('friends') || text.includes('group') || text.includes('circle') || 
      text.includes('community') || text.includes('talk to students')) {
    enginesToActivate.add('PEER_SUPPORT');
  }

  // 4. Check for Professional Therapy / Severe Distress
  if (text.includes('connect to a real person') || text.includes('real person') ||
      text.includes('talk to someone') || text.includes('therapist') || text.includes('counselor') || 
      text.includes('doctor') || text.includes('clinical') || text.includes('severe') || 
      text.includes('therapy') || text.includes('psychologist') || text.includes('professional help') ||
      text.includes('breakdown') || text.includes('getting worse') || text.includes('unbearable') ||
      text.includes('cannot take this') || text.includes('depressed for weeks') ||
      text.includes('/demo therapy') || text.includes('show therapy')) {
    enginesToActivate.add('PROFESSIONAL_SUPPORT');
    suggestedAction = 'THERAPY_BUTTON';
  }

  // 5. Check for Wellness & Habit Goals
  if (text.includes('goal') || text.includes('habit') || text.includes('sleep') || 
      text.includes('meditation') || text.includes('routine')) {
    enginesToActivate.add('WELLNESS');
  }

  // 6. Check for Motivation / /motivate command
  let motivateTopic = '';
  const isDirectMotivateCommand = text.startsWith('/motivate') || text.includes('/motivate');
  if (isDirectMotivateCommand || (text.includes('motivate me') && (text.includes('for') || text.includes('to')))) {
    motivateTopic = text.replace(/^\/motivate\s*/i, '').trim();
    if (!motivateTopic && text.includes('for ')) {
      motivateTopic = text.split('for ')[1]?.trim() || '';
    } else if (!motivateTopic && text.includes('to ')) {
      motivateTopic = text.split('to ')[1]?.trim() || '';
    }
    enginesToActivate.add('WELLNESS');
    detectedIntent = 'MOTIVATION';
    suggestedAction = 'MOTIVATE';
  }

  // 7. Check for Task Planning / /plan command
  let planTask = '';
  const isDirectPlanCommand = text.startsWith('/plan') || text.includes('/plan');
  if (isDirectPlanCommand || text.includes('plan my task') || text.includes('help me plan') || (text.includes('plan') && text.includes('how to'))) {
    planTask = text.replace(/^\/plan\s*/i, '').trim();
    if (!planTask && text.includes('plan ')) {
      planTask = text.split('plan ')[1]?.trim() || '';
    }
    enginesToActivate.add('WELLNESS');
    detectedIntent = 'PLAN_TASK';
    suggestedAction = 'PLAN_TASK';
  }

  return {
    engines: Array.from(enginesToActivate),
    intent: detectedIntent,
    action: suggestedAction,
    storyState,
    motivateTopic,
    planTask,
  };
}

/**
 * Main Orchestration Handler (100% Direct Groq / Gemini API)
 */
export async function executeZeniPipeline({
  userId,
  sessionId,
  message,
  history = [],
}) {
  // ── Step 1: Immediate Safety & Risk Assessment ───────────────────────────
  const risk = evaluateImmediateRisk(message);
  if (risk.isCrisis) {
    // Still extract memories even from crisis messages (fire-and-forget)
    extractAndSaveMemories(userId, message).catch(() => {});
    return {
      reply: "I hear you, and what you're feeling right now is real and valid. I'm really glad you reached out to me. You don't have to carry this alone — reaching out takes real courage. Can you tell me a little more about what's been happening for you?\n\n[ACTION:CRISIS]",
      action: 'CRISIS',
      safetyLevel: 'CRITICAL',
    };
  }

  // ── Step 2: Intent & Engine Routing ─────────────────────────────────────
  const routing = classifyIntentAndState(message, history);

  // ── Step 3: Fetch Context + User Memory in Parallel ─────────────────────
  const contextPromises = [];

  // Always fetch mood context, persistent user memory, and recent journal context
  contextPromises.push(getMoodContext(userId, 3).then(ctx => ({ key: 'mood', data: ctx })));
  contextPromises.push(loadUserMemoryString(userId).then(ctx => ({ key: 'memory', data: ctx })));
  contextPromises.push(getJournalContext(userId, 5).then(ctx => ({ key: 'journal', data: ctx })));

  if (routing.engines.includes('USER_STORY')) {
    contextPromises.push(getRelevantStories('stress', 2).then(ctx => ({ key: 'stories', data: ctx })));
  }
  if (routing.engines.includes('PEER_SUPPORT')) {
    contextPromises.push(getRelevantCircles('anxiety', 2).then(ctx => ({ key: 'circles', data: ctx })));
  }
  if (routing.engines.includes('PROFESSIONAL_SUPPORT')) {
    contextPromises.push(getAvailableTherapists(2).then(ctx => ({ key: 'therapists', data: ctx })));
  }
  if (routing.engines.includes('WELLNESS') || routing.intent === 'MOTIVATION' || routing.intent === 'PLAN_TASK') {
    contextPromises.push(getActiveWellnessGoals(userId, 2).then(ctx => ({ key: 'goals', data: ctx })));
    contextPromises.push(getCadenceContext(userId, 8, routing.motivateTopic || routing.planTask).then(ctx => ({ key: 'cadence', data: ctx })));
    contextPromises.push(getPulseContext(userId, 6).then(ctx => ({ key: 'pulse', data: ctx })));
  }

  const contextResults = await Promise.allSettled(contextPromises);
  const contextMap = {};
  for (const res of contextResults) {
    if (res.status === 'fulfilled' && res.value) {
      contextMap[res.value.key] = res.value.data;
    }
  }

  // ── Step 4: Assemble Context Payload for Model Execution ────────────────
  const structuredContextSummary = [];

  // Inject persistent user memory (highest priority context)
  if (contextMap.memory && typeof contextMap.memory === 'string' && contextMap.memory.length > 0) {
    structuredContextSummary.push(contextMap.memory);
  }

  if (contextMap.journal && contextMap.journal.length > 0) {
    structuredContextSummary.push(`Recent Journal Entries: ${JSON.stringify(contextMap.journal)}`);
  }
  if (contextMap.mood && contextMap.mood.length > 0) {
    structuredContextSummary.push(`Recent Mood Logs: ${JSON.stringify(contextMap.mood)}`);
  }
  if (contextMap.cadence) {
    if (contextMap.cadence.completedTasks?.length > 0) {
      structuredContextSummary.push(`User's Prior Accomplishments (Cadence Completed Tasks): ${JSON.stringify(contextMap.cadence.completedTasks)}`);
    }
    if (contextMap.cadence.activeTasks?.length > 0) {
      structuredContextSummary.push(`User's Active Tasks (Cadence): ${JSON.stringify(contextMap.cadence.activeTasks)}`);
    }
  }
  if (contextMap.pulse && contextMap.pulse.length > 0) {
    structuredContextSummary.push(`User's Habit Consistency & Streaks (Pulse): ${JSON.stringify(contextMap.pulse)}`);
  }
  if (contextMap.stories && contextMap.stories.length > 0) {
    structuredContextSummary.push(`Eligible Community Stories: ${JSON.stringify(contextMap.stories)}`);
  }
  if (contextMap.circles && contextMap.circles.length > 0) {
    structuredContextSummary.push(`Peer Circles Available: ${JSON.stringify(contextMap.circles)}`);
  }
  if (contextMap.therapists && contextMap.therapists.length > 0) {
    structuredContextSummary.push(`Verified Therapists: ${JSON.stringify(contextMap.therapists)}`);
  }
  if (contextMap.goals && contextMap.goals.length > 0) {
    structuredContextSummary.push(`Active Wellness Goals: ${JSON.stringify(contextMap.goals)}`);
  }

  const userContextString = structuredContextSummary.join('\n');

  // ── Step 4b: Contextual Action Directives ──────────────────────────────
  let actionInstruction = '';
  if (routing.action === 'STORY_BUTTONS') {
    actionInstruction = `STORY OFFER DIRECTIVE: The user is experiencing isolation, stress, or self-doubt. Express genuine empathy and ask if they would like to hear a relatable story of a peer who navigated a similar challenge. End your message with [ACTION:STORY_BUTTONS] so they can choose.`;
  } else if (routing.action === 'POST_STORY') {
    const targetStateDesc = routing.storyState ? `specifically regarding feeling "${routing.storyState}"` : 'their current emotional situation';
    actionInstruction = `STORY OVERCOME DIRECTIVE (Grounded in Zeni User Story Engine Master Prompt):
The user wants a relatable, uplifting overcoming story ${targetStateDesc}.
Synthesize their saved memories, recent journal entries, and mood history to understand their situation.
Then share a realistic, deeply comforting, and authentic overcoming story (100–160 words) about a peer who faced a very similar struggle (e.g. feeling depressed, overwhelmed, anxious, or burnt out). Describe what they felt, the small realistic shift that helped them move forward, and the perspective they gained.
Do NOT make unrealistic promises or minimize their feelings.
Conclude with a brief, warm sentence validating the user's strength.
At the very end of your response, you MUST append EXACTLY:
[ACTION:POST_STORY]
This action tag renders the interactive choices: "Feeling good" and "Connect to a real person".`;
  } else if (routing.action === 'MOTIVATE') {
    const topicDesc = routing.motivateTopic ? `specifically for: "${routing.motivateTopic}"` : 'for taking action and overcoming resistance';
    actionInstruction = `EVIDENCE-BASED MOTIVATION DIRECTIVE:
The user is asking for direct psychological motivation ${topicDesc}.
Review their user context: their saved memories, recent completed tasks from Cadence, and ongoing habit streaks from Pulse.
Reference their actual past achievements and proof of execution from the context if available (e.g. mention specific tasks or habits they completed).
Remind them that they have already proven they can follow through. Connect that past resilience to what they are facing right now.
Provide a crystal-clear, friction-free 2-minute starter action they can do this very minute to start moving.
Speak with infectious belief, grounded empathy, and authentic encouragement.`;
  } else if (routing.action === 'PLAN_TASK') {
    const taskDesc = routing.planTask ? `for: "${routing.planTask}"` : 'for their task or goal';
    actionInstruction = `TASK BREAKDOWN & ACTION PLAN DIRECTIVE:
The user wants you to plan their task ${taskDesc}.
Give them an immediate, high-momentum roadmap:
1. 2-Minute Micro Starter Step (virtually zero cognitive load, effortless first move).
2. 2-3 Bite-Sized Focus Sprints (15-25 minutes each, clear completion criteria).
3. Energy & Environment Tip (best context, e.g. laptop/phone, or time of day).
Make the steps concrete, realistic, and instantly actionable.`;
  } else if (routing.action === 'THERAPY_BUTTON') {
    actionInstruction = `PROFESSIONAL SUPPORT DIRECTIVE: The user is experiencing severe distress or asking to connect with a real person / therapist. Offer compassionate reassurance, normalize seeking human help, and warmly recommend speaking with a licensed therapist at ZenMind. End your message with [ACTION:THERAPY_BUTTON] so they can tap into the Therapy Hub.`;
  } else if (routing.engines.includes('USER_STORY') && (!contextMap.stories || contextMap.stories.length === 0)) {
    actionInstruction = `STORY GENERATION: No community stories are in the database right now. If appropriate, generate a brief authentic peer story (under 120 words) matching their emotional state. End with [ACTION:STORY_BUTTONS].`;
  }

  // ── Step 5: Direct AI Generation via Groq API ───────────────────────────
  const corePrompt = getPrompt('CORE') || '';
  const responsePrompt = getPrompt('RESPONSE_GEN') || '';
  
  // Assemble active engine instructions
  const activeEngineSnippets = routing.engines
    .filter(k => k !== 'CORE' && k !== 'RESPONSE_GEN')
    .map(k => {
      const p = getPrompt(k);
      return p ? `### Engine [${k}]:\n${p.slice(0, 1500)}` : '';
    })
    .filter(Boolean)
    .join('\n\n');

  const systemPrompt = [
    corePrompt.slice(0, 2500),
    activeEngineSnippets,
    userContextString ? `### User Context:\n${userContextString}` : '',
    actionInstruction,
    `CRITICAL LENGTH & BREVITY DIRECTIVE:
- Keep your response CONCISE, FOCUSED, and DIGESTIBLE (strictly 2 to 3 short paragraphs max, around 60 to 110 words total).
- NEVER send overwhelming essays, endless lists of exercises, or multi-step lectures. Give ONE simple, gentle thought or one practical step at a time.
- DO NOT artificially regurgitate the user's profile details (such as their CGPA, city, college, bike, or sports) unless they explicitly ask about it. Use context silently to understand their perspective, NOT as a trivia checklist to recite back to them. Never sound creepy or robotic.`,
    `CRITICAL FORMATTING RULE: Your response MUST be plain conversational text only. NEVER use markdown formatting. No asterisks (*), no bold (**), no italics, no bullet points, no hyphens (-) as list markers, no hash symbols (#), no numbered lists. Write naturally in flowing paragraphs and sentences like a real person texting. Use line breaks between paragraphs for readability. Do not structure your response as a list.`,
  ].filter(Boolean).join('\n\n');

  const completionMessages = [
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  const reply = await generateAICompletion({
    systemPrompt,
    messages: completionMessages,
    temperature: 0.6,
    maxTokens: 220,
  });

  if (!reply) {
    throw new Error('Groq AI service failed to generate a response. Please check GROQ_API_KEY / AI_API_KEY.');
  }

  // ── Step 6: Extract & save memories from user message (fire-and-forget) ─
  extractAndSaveMemories(userId, message).catch(err => {
    console.error('[Orchestrator] Memory extraction failed:', err.message);
  });

  // ── Step 7: Strip markdown formatting from reply ──────────────────────
  const cleanReply = sanitizeMarkdown(reply);

  // ── Step 8: Response Validation & Action Tag extraction ────────────────
  const ACTION_RE = /\[ACTION:(STORY_BUTTONS|POST_STORY|THERAPY_BUTTON|CRISIS)\]/g;
  const actionMatch = new RegExp(ACTION_RE.source, 'g').exec(cleanReply);
  const detectedAction = actionMatch ? actionMatch[1] : (routing.action || null);

  let finalReply = cleanReply;
  // If an action was classified but the AI omitted the tag, append it
  if (detectedAction && !finalReply.includes(`[ACTION:${detectedAction}]`)) {
    finalReply = `${finalReply.trim()}\n\n[ACTION:${detectedAction}]`;
  }

  return {
    reply: finalReply,
    action: detectedAction,
    safetyLevel: 'STANDARD',
  };
}

/**
 * Strip markdown formatting from AI output while preserving [ACTION:*] tags.
 */
function sanitizeMarkdown(text) {
  if (!text || typeof text !== 'string') return text;

  return text
    // Strip reasoning / thought tags
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    // Remove bold **text** or __text__
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    // Remove italic *text* or _text_ (but not inside words like don't)
    .replace(/(?<!\w)\*(.+?)\*(?!\w)/g, '$1')
    .replace(/(?<!\w)_(.+?)_(?!\w)/g, '$1')
    // Remove heading markers (### Heading)
    .replace(/^#{1,6}\s+/gm, '')
    // Remove bullet point markers (* item or - item) at start of lines
    .replace(/^\s*[\*\-]\s+/gm, '')
    // Remove numbered list markers (1. item)
    .replace(/^\s*\d+\.\s+/gm, '')
    // Collapse multiple blank lines into one
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
