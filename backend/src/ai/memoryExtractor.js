import UserMemory from '../models/UserMemory.js';
import { generateAICompletion } from './aiProvider.js';

/**
 * ── Memory Extractor ────────────────────────────────────────────────────────
 * Scans a user message for personal facts and major life events.
 * Runs as fire-and-forget after each AI response — never blocks the chat.
 */

/**
 * Regex-based fast extraction for common personal facts.
 * Returns an array of { key, value, category } objects.
 */
function regexExtract(text) {
  const facts = [];
  const lower = text.toLowerCase();

  // Name patterns
  const nameMatch = text.match(/(?:my name is|i'?m called|call me|i am)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
  if (nameMatch) facts.push({ key: 'name', value: nameMatch[1].trim(), category: 'personal' });

  // Age patterns
  const ageMatch = text.match(/(?:i'?m|i am|my age is|age)\s*:?\s*(\d{1,3})\s*(?:years?\s*old|yrs?\s*old|yo)?/i);
  if (ageMatch && Number(ageMatch[1]) > 0 && Number(ageMatch[1]) < 120) {
    facts.push({ key: 'age', value: ageMatch[1], category: 'personal' });
  }

  // Gender
  const genderMatch = text.match(/(?:i'?m a |i am a )(boy|girl|man|woman|male|female|guy|non-?binary)/i);
  if (genderMatch) facts.push({ key: 'gender', value: genderMatch[1].trim(), category: 'personal' });

  // School / College / University
  const eduMatch = text.match(/(?:i (?:go to|study at|attend|am (?:in|at|from))|my (?:school|college|university|uni) is)\s+(.{3,60}?)(?:\.|,|$|\s+and\s)/i);
  if (eduMatch) facts.push({ key: 'school', value: eduMatch[1].trim(), category: 'education' });

  // Year / Class / Grade / Semester
  const yearMatch = text.match(/(?:i'?m in|my)\s*(?:class|year|grade|semester|sem)\s*:?\s*(\d{1,2}(?:st|nd|rd|th)?(?:\s*year)?)/i);
  if (yearMatch) facts.push({ key: 'year', value: yearMatch[1].trim(), category: 'education' });

  // Branch / Major / Stream
  const branchMatch = text.match(/(?:my (?:branch|major|stream|course|department|dept) is|i(?:'m| am) (?:in|studying|doing))\s+(.{2,50}?)(?:\.|,|$|\s+at\s)/i);
  if (branchMatch) facts.push({ key: 'branch', value: branchMatch[1].trim(), category: 'education' });

  // Relationship status
  const relMatch = text.match(/(?:i'?m|i am)\s+(single|in a relationship|engaged|married|dating|committed|broken up|divorced)/i);
  if (relMatch) facts.push({ key: 'relationship_status', value: relMatch[1].trim(), category: 'relationship' });

  // Partner name
  const partnerMatch = text.match(/(?:my (?:boyfriend|girlfriend|partner|gf|bf|wife|husband) (?:is|name is))\s+([A-Z][a-z]+)/i);
  if (partnerMatch) facts.push({ key: 'partner_name', value: partnerMatch[1].trim(), category: 'relationship' });

  // Vehicle / Bike / Car
  const bikeMatch = text.match(/(?:my (?:bike|motorcycle|scooter|scooty|car|vehicle) is|i (?:have|got|ride|drive) a)\s+(.{3,50}?)(?:\.|,|!|$)/i);
  if (bikeMatch) facts.push({ key: 'vehicle', value: bikeMatch[1].trim(), category: 'vehicle' });

  // Favorite things
  const favMatch = text.match(/(?:my fav(?:ourite|orite)?\s+(\w+)\s+is)\s+(.{2,60}?)(?:\.|,|!|$)/i);
  if (favMatch) facts.push({ key: `favorite_${favMatch[1].toLowerCase()}`, value: favMatch[2].trim(), category: 'favorite' });

  // Hobbies / Sports / Activities (e.g. "I love basketball", "I play cricket", "My hobby is painting")
  const hobbyMatch = text.match(/(?:i (?:love|like|play|enjoy|practice)|my (?:hobby|sport|passion) is)\s+(basketball|cricket|football|soccer|badminton|tennis|swimming|gym|workout|cycling|running|reading|writing|guitar|piano|singing|painting|drawing|sketching|gaming|chess|photography|coding)(?:\.|,|!|$|\s+and\s)/i);
  if (hobbyMatch) facts.push({ key: 'hobby', value: hobbyMatch[1].trim(), category: 'hobby' });

  // Job / Work
  const jobMatch = text.match(/(?:i (?:work at|work for|am working at)|my (?:job|company|workplace) is)\s+(.{3,60}?)(?:\.|,|!|$)/i);
  if (jobMatch) facts.push({ key: 'workplace', value: jobMatch[1].trim(), category: 'career' });

  // City / Location
  const cityMatch = text.match(/(?:i (?:live in|am from|stay in|belong to)|my (?:city|hometown|location) is)\s+(.{2,40}?)(?:\.|,|!|$)/i);
  if (cityMatch) facts.push({ key: 'location', value: cityMatch[1].trim(), category: 'personal' });

  return facts;
}

/**
 * Detect major life events from a message using keywords.
 * Returns an array of { key, value, category } objects.
 */
function detectEvents(text) {
  const events = [];
  const lower = text.toLowerCase();

  const EVENT_PATTERNS = [
    { pattern: /(?:tomorrow|today|yesterday|upcoming|have|got)\s+(?:a\s+)?(?:placement|campus|company)?\s*(?:drive|placement\s*drive|interview|mock\s*interview)/i, key: 'placement_drive', category: 'career' },
    { pattern: /(?:got|received|had)\s+(?:a\s+)?reject(?:ion|ed)/i, key: 'rejection', category: 'career' },
    { pattern: /(?:got|received)\s+(?:a\s+)?(?:job|offer|selected|placed)/i, key: 'job_offer', category: 'career' },
    { pattern: /(?:broke up|breakup|break up|broken up|dumped)/i, key: 'breakup', category: 'relationship' },
    { pattern: /(?:started dating|got into a relationship|new relationship)/i, key: 'new_relationship', category: 'relationship' },
    { pattern: /(?:passed|cleared|cracked)\s+(?:my\s+)?(?:exam|test|interview|viva)/i, key: 'exam_pass', category: 'education' },
    { pattern: /(?:failed|flunked)\s+(?:my\s+)?(?:exam|test|subject|paper)/i, key: 'exam_fail', category: 'education' },
    { pattern: /(?:got\s+(?:a\s+)?new\s+(?:bike|car|vehicle|scooty|scooter))/i, key: 'new_vehicle', category: 'vehicle' },
    { pattern: /(?:lost\s+(?:my\s+)?(?:dad|mom|father|mother|parent|grandpa|grandma|friend|pet))/i, key: 'loss', category: 'family' },
    { pattern: /(?:got\s+(?:admitted|hospitalized|diagnosed))/i, key: 'health_event', category: 'health' },
    { pattern: /(?:graduated|completed\s+(?:my\s+)?(?:degree|course|college|school))/i, key: 'graduation', category: 'milestone' },
    { pattern: /(?:moved\s+to|shifted\s+to|relocated)/i, key: 'relocation', category: 'milestone' },
    { pattern: /(?:got\s+married|wedding|engaged)/i, key: 'marriage', category: 'milestone' },
  ];

  for (const { pattern, key, category } of EVENT_PATTERNS) {
    if (pattern.test(text)) {
      // Extract a short excerpt around the match for context
      const match = text.match(pattern);
      const idx = match ? match.index : 0;
      const excerpt = text.slice(Math.max(0, idx - 20), idx + 80).trim();
      events.push({ key, value: excerpt, category });
    }
  }

  return events;
}

/**
 * Use AI to extract facts and events that regex missed.
 * Only called when regex found nothing (to save API calls).
 */
async function aiExtract(userMessage) {
  try {
    const prompt = `You are a memory extraction system. Analyze this message and extract personal facts or major life events.

RULES:
- Only extract CLEAR, EXPLICIT facts the user stated about themselves
- Do NOT infer or guess
- Return ONLY a valid JSON array. No markdown, no explanation.
- If nothing to extract, return []

Each item format: {"type":"fact|event","key":"short_key","value":"the detail","category":"personal|vehicle|education|relationship|favorite|career|health|milestone|family|hobby|finance|other"}

User message: "${userMessage.replace(/"/g, '\\"')}"`;

    const result = await generateAICompletion({
      systemPrompt: prompt,
      messages: [{ role: 'user', content: 'Extract memories from the above message.' }],
      temperature: 0.1,
      maxTokens: 300,
    });

    if (!result) return [];

    // Parse JSON from the response
    const jsonMatch = result.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];

    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      item => item && item.key && item.value && item.type
    );
  } catch (err) {
    console.error('[MemoryExtractor] AI extraction error:', err.message);
    return [];
  }
}

function getIstTime() {
  const now = new Date();
  const istDate = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const day = istDate.toLocaleDateString('en-IN', { weekday: 'long' });
  const date = istDate.toLocaleDateString('en-IN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const time = istDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) + ' IST';
  return { day, date, time, timestamp: now };
}

/**
 * Main entry point: extract and persist memories from a user message.
 * Fire-and-forget — never throws.
 */
export async function extractAndSaveMemories(userId, userMessage) {
  if (!userId || !userMessage || typeof userMessage !== 'string') return;
  if (userMessage.length < 5) return; // Too short to contain useful info

  try {
    const { day, date, time, timestamp } = getIstTime();

    // 1. Fast regex extraction
    const regexFacts = regexExtract(userMessage);
    const regexEvents = detectEvents(userMessage);

    let allItems = [
      ...regexFacts.map(f => ({ type: 'fact', ...f })),
      ...regexEvents.map(e => ({ type: 'event', ...e })),
    ];

    // 2. If regex found nothing and message is substantial, try AI extraction
    if (allItems.length === 0 && userMessage.length > 30) {
      const aiItems = await aiExtract(userMessage);
      allItems = aiItems;
    }

    if (allItems.length === 0) return;

    // 3. Persist to MongoDB
    for (const item of allItems) {
      if (item.type === 'fact') {
        // Upsert: if fact already exists with same key, move old value to previous
        const existing = await UserMemory.findOne({
          userId,
          type: 'fact',
          key: item.key,
        });

        if (existing) {
          // Only update if value actually changed
          if (existing.value.toLowerCase() !== item.value.toLowerCase()) {
            existing.previous.push(existing.value);
            existing.value = item.value;
            existing.day = day;
            existing.date = date;
            existing.time = time;
            existing.timestamp = timestamp;
            await existing.save();
            console.log(`[Memory] Updated fact '${item.key}': ${item.value} (was: ${existing.previous.at(-1)}) at ${day} ${time}`);
          }
        } else {
          await UserMemory.create({
            userId,
            type: 'fact',
            category: item.category || 'other',
            key: item.key,
            value: item.value,
            day,
            date,
            time,
            timestamp,
            source: 'ai_extracted',
          });
          console.log(`[Memory] Saved new fact '${item.key}': ${item.value} at ${day} ${time}`);
        }
      } else if (item.type === 'event') {
        await UserMemory.create({
          userId,
          type: 'event',
          category: item.category || 'other',
          key: item.key,
          value: item.value,
          day,
          date,
          time,
          timestamp,
          source: 'ai_extracted',
        });
        console.log(`[Memory] Saved event '${item.key}': ${item.value} at ${day} ${time}`);
      }
    }
  } catch (err) {
    console.error('[MemoryExtractor] Error:', err.message);
  }
}

/**
 * Load all memories for a user, formatted as a string for the AI system prompt.
 */
export async function loadUserMemoryString(userId) {
  if (!userId) return '';
  try {
    const memories = await UserMemory.find({ userId }).sort({ updatedAt: -1 }).lean();
    if (!memories || memories.length === 0) return '';

    const facts = memories.filter(m => m.type === 'fact');
    const events = memories
      .filter(m => m.type === 'event')
      .slice(0, 10); // Last 10 events

    const lines = [];

    if (facts.length > 0) {
      lines.push('User Background Context (CONFIDENTIAL - DO NOT recite or list these personal stats back to the user):');
      for (const f of facts) {
        let line = `- ${f.key}: ${f.value}`;
        const timeStampStr = [f.day, f.date, f.time].filter(Boolean).join(', ');
        if (timeStampStr) {
          line += ` [recorded: ${timeStampStr}]`;
        }
        if (f.previous && f.previous.length > 0) {
          line += ` (previously: ${f.previous.join(', ')})`;
        }
        lines.push(line);
      }
    }

    if (events.length > 0) {
      lines.push('');
      lines.push('Recent Life Events:');
      for (const e of events) {
        const timeStampStr = [e.day, e.date, e.time].filter(Boolean).join(', ') ||
          (e.timestamp ? new Date(e.timestamp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
        lines.push(`- [${timeStampStr}] ${e.key}: ${e.value}`);
      }
    }

    return lines.join('\n');
  } catch (err) {
    console.error('[Memory] Failed to load memories:', err.message);
    return '';
  }
}
