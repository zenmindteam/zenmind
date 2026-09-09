import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Potential paths where the 18 markdown prompt files reside
const SEARCH_PATHS = [
  path.resolve(__dirname, '../../../public/aiarch'),
  path.resolve(__dirname, '../../../../public/aiarch'),
  path.resolve(process.cwd(), 'public/aiarch'),
  'D:/0000000 Projects/00 MAJOR/ZenMindFinal/public/aiarch',
];

export const ENGINE_KEYS = {
  CORE: 'Zeni_Core_Master_Prompt.md',
  SAFETY: 'Zeni_Safety_and_Risk_Engine_Master_Prompt.md',
  CONVERSATION_STATE: 'Zeni_Conversation_State_Engine_Master_Prompt.md',
  EMOTION_INTENT: 'Zeni_Emotion_and_Intent_Analysis_Engine_Master_Prompt.md',
  MOOD_CONTEXT: 'Zeni_Mood_Context_Longitudinal_Analysis_Engine_Master_Prompt.md',
  JOURNAL_INSIGHT: 'Zeni_Journal_Insight_Engine_Master_Prompt.md',
  COPING_STRATEGY: 'Zeni_Coping_Strategy_Engine_Master_Prompt.md',
  COPING_FOLLOWUP: 'Zeni_Coping_Followup_Engine_Master_Prompt.md',
  USER_STORY: 'Zeni_User_Story_Engine_Master_Prompt.md',
  PEER_SUPPORT: 'Zeni_Peer_Support_and_Circle_Routing_Engine_Master_Prompt.md',
  PROFESSIONAL_SUPPORT: 'Zeni_Professional_Support_and_Therapist_Handoff_Engine_Master_Prompt.md',
  WELLNESS: 'Zeni_Wellness_Recommendation_Engine_Master_Prompt.md',
  LONGITUDINAL: 'Zeni_Longitudinal_Insight_Engine_Master_Prompt.md',
  CONTINUITY: 'Zeni_Followup_and_Continuity_Engine_Master_Prompt.md',
  RESPONSE_GEN: 'Zeni_Response_Generation_and_Quality_Validation_Engine_Master_Prompt.md',
  ORCHESTRATOR: 'Zeni_Master_Orchestrator_and_Engine_Integration_Prompt.md',
  CONTEXT_POLICY: 'Zeni_Context_Memory_and_Data_Access_Policy.md',
  EVALUATION: 'Zeni_Evaluation_Red_Teaming_and_Testing_Framework.md',
};

const promptCache = new Map();
let promptDirectory = null;

/**
 * Locate the directory containing the 18 prompt files.
 */
function findPromptDirectory() {
  if (promptDirectory) return promptDirectory;

  for (const candidate of SEARCH_PATHS) {
    try {
      if (fs.existsSync(candidate)) {
        const testFile = path.join(candidate, ENGINE_KEYS.CORE);
        if (fs.existsSync(testFile)) {
          promptDirectory = candidate;
          console.log(`[PromptRegistry] Prompt directory loaded: ${candidate}`);
          return candidate;
        }
      }
    } catch (e) {
      // continue checking next path
    }
  }

  console.warn('[PromptRegistry] Could not automatically locate aiarch prompt directory.');
  return null;
}

/**
 * Get the exact, unmodified text of a specific prompt engine.
 * @param {string} engineKey - One of ENGINE_KEYS keys (e.g. 'CORE', 'SAFETY', etc.)
 * @returns {string} Raw prompt content
 */
export function getPrompt(engineKey) {
  const fileName = ENGINE_KEYS[engineKey] || engineKey;
  if (promptCache.has(fileName)) {
    return promptCache.get(fileName);
  }

  const dir = findPromptDirectory();
  if (!dir) return '';

  const filePath = path.join(dir, fileName);
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      promptCache.set(fileName, content);
      return content;
    }
  } catch (err) {
    console.error(`[PromptRegistry] Error reading prompt ${fileName}:`, err.message);
  }

  return '';
}

/**
 * Preload all 18 prompts into in-memory cache for fast, non-blocking execution.
 */
export function preloadAllPrompts() {
  const dir = findPromptDirectory();
  if (!dir) return false;

  let loadedCount = 0;
  for (const [key, fileName] of Object.entries(ENGINE_KEYS)) {
    const content = getPrompt(key);
    if (content) loadedCount++;
  }
  console.log(`[PromptRegistry] Preloaded ${loadedCount}/${Object.keys(ENGINE_KEYS).length} Zeni engine prompts.`);
  return loadedCount > 0;
}

// Initial preload on module load
preloadAllPrompts();
