import { Logger } from '@nestjs/common';

const logger = new Logger('OmniRouteClient');

export type OmniRouteFunction = 'assistant' | 'reports' | 'learning_identity';

const modelEnvironmentVariables: Record<OmniRouteFunction, string> = {
  assistant: 'OMNIROUTE_MODEL_ASSISTANT',
  reports: 'OMNIROUTE_MODEL_REPORTS',
  learning_identity: 'OMNIROUTE_MODEL_LEARNING_IDENTITY',
};

/** Reads the explicit model for one job; the model choice never falls back. */
export function getOmniRouteModel(job: OmniRouteFunction): string {
  const variable = modelEnvironmentVariables[job];
  const model = process.env[variable]?.trim();
  if (!model || model.startsWith('replace-')) {
    throw new Error(
      `${variable} is required. Set it to an available model identifier from the OmniRoute catalog.`,
    );
  }
  return model;
}

/** Validates all per-job models before the backend starts accepting traffic. */
export function validateOmniRouteModels(): void {
  for (const job of Object.keys(modelEnvironmentVariables) as OmniRouteFunction[]) {
    getOmniRouteModel(job);
  }
}

export type OmniRouteMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};
export type OmniRouteUsage = { inputTokens?: number; outputTokens?: number };

/** Sends one request to the configured OpenAI-compatible OmniRoute gateway. */
export async function callOmniRouteChatCompletion(
  messages: OmniRouteMessage[],
  model: string,
  job: OmniRouteFunction,
  onUsage?: (usage: OmniRouteUsage) => Promise<void> | void,
): Promise<string> {
  const variable = modelEnvironmentVariables[job];
  if (!model.trim() || model.startsWith('replace-')) {
    throw new Error(
      `${variable} is required. Set it to an available model identifier from the OmniRoute catalog.`,
    );
  }
  const baseUrl =
    process.env.AI_GATEWAY_URL || 'https://ai-gateway.jeasr.internal/v1';
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const apiKey = process.env.OMNIROUTE_API_KEY;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model, messages }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    throw new Error(`OmniRoute returned HTTP ${response.status}`);
  }

  const result: any = await response.json();
  const usage = result?.usage;
  const inputTokens = usage?.prompt_tokens ?? usage?.input_tokens;
  const outputTokens = usage?.completion_tokens ?? usage?.output_tokens;
  logger.log(
    `usage job=${job} model=${model} input_tokens=${Number.isFinite(inputTokens) ? inputTokens : 'unknown'} output_tokens=${Number.isFinite(outputTokens) ? outputTokens : 'unknown'}`,
  );
  await onUsage?.({
    inputTokens: Number.isFinite(inputTokens) ? inputTokens : undefined,
    outputTokens: Number.isFinite(outputTokens) ? outputTokens : undefined,
  });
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
