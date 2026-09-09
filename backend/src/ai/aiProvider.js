/**
 * Unified AI Provider Client for Groq & Gemini
 * Automatically falls back between Groq, Gemini, and custom OpenAI-compatible endpoints.
 */

/**
 * Call Groq API
 */
async function callGroq({ systemPrompt, messages, temperature = 0.6, maxTokens = 1000 }) {
  const apiKey = (process.env.GROQ_API_KEY || process.env.AI_API_KEY || '').trim();
  const apiUrl = (process.env.GROQ_API_URL || process.env.AI_API_URL || 'https://api.groq.com/openai/v1').trim();
  
  const payloadMessages = [];
  if (systemPrompt) {
    payloadMessages.push({ role: 'system', content: systemPrompt });
  }
  if (Array.isArray(messages)) {
    payloadMessages.push(...messages);
  }

  // Candidate Groq models — only currently active and responsive chat models
  const candidateModels = [
    'qwen/qwen3.8-27b',
    'qwen/qwen3.6-27b',
  ];

  let lastError = null;

  for (const targetModel of candidateModels) {
    try {
      const requestBody = {
        model: targetModel,
        messages: payloadMessages,
        max_tokens: maxTokens,
        temperature,
        reasoning_format: 'hidden',
      };

      const res = await fetch(`${apiUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
      });

      if (res.ok) {
        const data = await res.json();
        const content = data.choices?.[0]?.message?.content?.trim();
        if (content) return content;
      } else {
        const errText = await res.text();
        console.warn(`[AIProvider] Groq model '${targetModel}' returned ${res.status}:`, errText);
        lastError = new Error(`Groq API Error (${res.status}): ${errText}`);
      }
    } catch (netErr) {
      console.error(`[AIProvider] Groq Network Fetch Error on '${targetModel}':`, netErr.message);
      lastError = netErr;
    }
  }

  throw lastError || new Error('All Groq candidate models failed.');
}

/**
 * Call Google Gemini API
 */
async function callGemini({ systemPrompt, messages, temperature = 0.6, maxTokens = 1000 }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-1.5-flash';

  if (!apiKey) return null;

  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const body = {
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
    },
  };

  if (systemPrompt) {
    body.systemInstruction = {
      parts: [{ text: systemPrompt }],
    };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error('[AIProvider] Gemini error:', res.status, err);
    return null;
  }

  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

/**
 * Main completion generator with automatic provider fallback:
 * Priority: 1. Groq -> 2. Gemini -> 3. Custom endpoint
 */
export async function generateAICompletion({
  systemPrompt = '',
  messages = [],
  temperature = 0.6,
  maxTokens = 1000,
}) {
  let lastError = null;

  // 1. Try Groq
  const groqKey = process.env.GROQ_API_KEY || process.env.AI_API_KEY;
  if (groqKey) {
    try {
      const groqRes = await callGroq({ systemPrompt, messages, temperature, maxTokens });
      if (groqRes) return groqRes;
    } catch (err) {
      lastError = err;
      console.warn('[AIProvider] Groq call failed:', err.message);
    }
  }

  // 2. Try Gemini
  if (process.env.GEMINI_API_KEY) {
    try {
      const geminiRes = await callGemini({ systemPrompt, messages, temperature, maxTokens });
      if (geminiRes) return geminiRes;
    } catch (err) {
      lastError = err;
      console.warn('[AIProvider] Gemini call failed:', err.message);
    }
  }

  if (lastError) {
    throw lastError;
  }
  return null;
}
