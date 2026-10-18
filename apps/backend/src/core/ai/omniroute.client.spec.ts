import { Logger } from '@nestjs/common';
import {
  callOmniRouteChatCompletion,
  getOmniRouteModel,
} from './omniroute.client';

describe('OmniRoute client configuration and privacy', () => {
  afterEach(() => {
    delete process.env.OMNIROUTE_MODEL;
    delete process.env.AI_GATEWAY_URL;
    jest.restoreAllMocks();
  });

  it('requires the model identifier and has no fallback', () => {
    delete process.env.OMNIROUTE_MODEL;
    expect(() => getOmniRouteModel()).toThrow(/OMNIROUTE_MODEL is required/);

    process.env.OMNIROUTE_MODEL = 'replace-with-exact-model-id-from-OmniRoute';
    expect(() => getOmniRouteModel()).toThrow(/OMNIROUTE_MODEL is required/);
  });

  it('sends the configured model and logs token counts without logging prompt text', async () => {
    process.env.OMNIROUTE_MODEL = 'test/client-model';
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
      callOmniRouteChatCompletion([{ role: 'user', content: prompt }]),
    ).resolves.toBe('answer');

    const requestBody = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[0][1].body,
    );
    expect(requestBody.model).toBe('test/client-model');
    expect(logSpy).toHaveBeenCalledWith(
      'usage input_tokens=17 output_tokens=6',
    );
    expect(logSpy.mock.calls.flat().join(' ')).not.toContain(prompt);
  });
});
