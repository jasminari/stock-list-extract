export const DEFAULT_SUMMARY_MODEL = 'nvidia/nemotron-3.5-lightning:free';
const FALLBACK_MODEL = 'google/gemma-4-26b-a4b-it:free';
export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const RETRYABLE = [404, 429, 502, 503];

/** Which service answers summaries: Gemini when GEMINI_API_KEY is set, else OpenRouter, else none. */
export function summaryProvider(env = process.env) {
  return env.GEMINI_API_KEY ? 'gemini' : env.OPENROUTER_API_KEY ? 'openrouter' : null;
}

/** Label stored next to a saved summary, from the model id the API reported. */
export function summaryModelLabel(model) {
  return `${/^(models\/)?gemini/.test(model) ? 'google' : 'openrouter'}:${model}`;
}

// Gemini 3 cannot switch thinking off, and thinking spends max_tokens: ask for the least
// and leave room for the answer. `reasoning` is an OpenRouter-only field.
function geminiBody({reasoning, ...body}, model) {
  return {...body, model, reasoning_effort: 'minimal', max_tokens: Math.max(body.max_tokens || 0, 2000)};
}

/**
 * Send a chat completion to the configured provider. With GEMINI_API_KEY the request goes to
 * Gemini (paid, GEMINI_MODEL or Flash-Lite); OpenRouter free models stay as the fallback and
 * are the only route when no Gemini key is set. Unavailable models are retried in order.
 */
export async function summaryFetch(url, options, fetcher = fetch, env = process.env) {
  const body = JSON.parse(options.body);
  const attempts = [];
  if (env.GEMINI_API_KEY) {
    const headers = {...options.headers, Authorization: `Bearer ${env.GEMINI_API_KEY}`};
    for (const model of new Set([env.GEMINI_MODEL, DEFAULT_GEMINI_MODEL, GEMINI_FALLBACK_MODEL].filter(Boolean))) {
      attempts.push({url: GEMINI_URL, headers, body: geminiBody(body, model)});
    }
  }
  if (!env.GEMINI_API_KEY || env.OPENROUTER_API_KEY) {
    for (const model of new Set([body.model, DEFAULT_SUMMARY_MODEL, FALLBACK_MODEL].filter(Boolean))) {
      attempts.push({url, headers: options.headers, body: {...body, model}});
    }
  }
  let response;
  for (const attempt of attempts) {
    response = await fetcher(attempt.url, {...options, headers: attempt.headers, body: JSON.stringify(attempt.body), signal: AbortSignal.timeout(60000)});
    if (response.ok || !RETRYABLE.includes(response.status)) return response;
  }
  return response;
}
