import { Logger } from '@nestjs/common';
import {
  callOmniRouteChatCompletion,
  getOmniRouteModel,
} from './omniroute.client';

describe('OmniRoute client configuration and privacy', () => {
  afterEach(() => {
    delete process.env.OMNIROUTE_MODEL_ASSISTANT;
    delete process.env.OMNIROUTE_MODEL_REPORTS;
    delete process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY;
    delete process.env.AI_GATEWAY_URL;
    jest.restoreAllMocks();
  });

  it('requires all three model identifiers and rejects example values without fallback', () => {
    const settings = [
      ['assistant', 'OMNIROUTE_MODEL_ASSISTANT'],
      ['reports', 'OMNIROUTE_MODEL_REPORTS'],
      ['learning_identity', 'OMNIROUTE_MODEL_LEARNING_IDENTITY'],
    ] as const;
    for (const [job, variable] of settings) {
      delete process.env[variable];
      expect(() => getOmniRouteModel(job)).toThrow(`${variable} is required`);
      process.env[variable] = 'replace-with-example';
      expect(() => getOmniRouteModel(job)).toThrow(`${variable} is required`);
    }
  });

  it('sends the configured model and logs token counts without logging prompt text', async () => {
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/client-model';
    process.env.AI_GATEWAY_URL = 'http://localhost:9999/v1';
    const prompt = 'PRIVATE TEST QUESTION CONTENT';
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'answer' } }],
          usage: { prompt_tokens: 17, completion_tokens: 6, total_tokens: 23 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await expect(
      callOmniRouteChatCompletion(
        [{ role: 'user', content: prompt }],
        'test/client-model',
        'assistant',
      ),
    ).resolves.toBe('answer');

    const requestBody = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[0][1].body,
    );
    expect(requestBody.model).toBe('test/client-model');
    expect(logSpy).toHaveBeenCalledWith(
      'usage job=assistant model=test/client-model input_tokens=17 output_tokens=6',
    );
    expect(logSpy.mock.calls.flat().join(' ')).not.toContain(prompt);
  });
});
