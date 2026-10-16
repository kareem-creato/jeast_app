export const OMNIROUTE_GEMINI_MODEL = 'Gemini 3.3';

export type OmniRouteMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

/** Sends one request to the configured OpenAI-compatible OmniRoute gateway. */
export async function callOmniRouteChatCompletion(
  messages: OmniRouteMessage[],
): Promise<string> {
  const baseUrl = process.env.AI_GATEWAY_URL || 'https://ai-gateway.jeasr.internal/v1';
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const apiKey = process.env.OMNIROUTE_API_KEY;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model: OMNIROUTE_GEMINI_MODEL, messages }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    throw new Error(`OmniRoute returned HTTP ${response.status}`);
  }

  const result: any = await response.json();
  const content = result?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('OmniRoute response did not contain assistant text');
  }
  return content.trim();
}

/** Parses JSON returned as plain text or inside a Markdown code fence. */
export function parseOmniRouteJson(content: string): any {
  const normalized = content
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(normalized);
}
