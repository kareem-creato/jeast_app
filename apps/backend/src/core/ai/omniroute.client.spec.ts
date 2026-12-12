import { Logger } from '@nestjs/common';
import * as dns from 'node:dns';
import {
  assertSafeGatewayUrl,
  callOmniRouteChatCompletion,
  getOmniRouteModel,
  validateOmniRouteModels,
} from './omniroute.client';

// Node 26 exposes dns.lookup as a non-configurable property. Replace the module
// export for this isolated unit test instead of spying on the real resolver.
jest.mock('node:dns', () => {
  const actual = jest.requireActual('node:dns');
  return { ...actual, lookup: jest.fn() };
});

describe('OmniRoute client configuration and privacy', () => {
  const priorNodeEnv = process.env.NODE_ENV;
  const priorApiKey = process.env.OMNIROUTE_API_KEY;

  afterEach(() => {
    delete process.env.OMNIROUTE_MODEL_ASSISTANT;
    delete process.env.OMNIROUTE_MODEL_REPORTS;
    delete process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY;
    delete process.env.AI_GATEWAY_URL;
    if (priorNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = priorNodeEnv;
    if (priorApiKey === undefined) delete process.env.OMNIROUTE_API_KEY;
    else process.env.OMNIROUTE_API_KEY = priorApiKey;
    jest.restoreAllMocks();
    jest.mocked(dns.lookup).mockReset();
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

  it('requires an explicit HTTPS gateway and API key in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.AI_GATEWAY_URL;
    delete process.env.OMNIROUTE_API_KEY;
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'prod/assistant';
    process.env.OMNIROUTE_MODEL_REPORTS = 'prod/reports';
    process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY = 'prod/identity';

    expect(() => validateOmniRouteModels()).toThrow('AI_GATEWAY_URL');

    process.env.AI_GATEWAY_URL = 'http://gateway.internal/v1';
    expect(() => validateOmniRouteModels()).toThrow('HTTPS');

    process.env.AI_GATEWAY_URL = 'https://ai-gateway.example.test/v1';
    expect(() => validateOmniRouteModels()).toThrow('OMNIROUTE_API_KEY');

    process.env.OMNIROUTE_API_KEY = 'configured-key';
    expect(() => validateOmniRouteModels()).not.toThrow();
  });

  it('rejects loopback, private, link-local, multicast, reserved and obfuscated gateway hosts', () => {
    const blockedHosts = [
      'http://localhost:9999/v1',
      'http://127.0.0.1:9999/v1',
      'http://0.0.0.0/v1',
      'http://10.1.2.3/v1',
      'http://192.168.1.10/v1',
      'http://172.16.0.5/v1',
      'http://169.254.169.254/latest/v1',
      'http://100.64.0.1/v1',
      'http://224.0.0.1/v1',
      'http://240.0.0.1/v1',
      'http://[::1]/v1',
      'http://[::ffff:127.0.0.1]/v1',
      'http://[fd00::1]/v1',
      'http://[fe80::1]/v1',
      'http://[ff02::1]/v1',
      'http://2130706433/v1',
      'http://0x7f000001/v1',
      'http://127.1/v1',
      'http://foo.localhost/v1',
    ];
    for (const url of blockedHosts)
      expect(() => assertSafeGatewayUrl(url)).toThrow(/must not point/);
    expect(() =>
      assertSafeGatewayUrl('https://ai-gateway.example.test/v1'),
    ).not.toThrow();
  });

  it('fails closed when production DNS resolves to a forbidden address or errors', async () => {
    process.env.NODE_ENV = 'production';
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'prod/assistant';
    process.env.AI_GATEWAY_URL = 'https://gateway.example.test/v1';
    process.env.OMNIROUTE_API_KEY = 'configured-key';
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'answer' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    jest.mocked(dns.lookup).mockImplementation(((
      _hostname: string,
      _options: any,
      callback: any,
    ) =>
      callback(null, [
        { address: '169.254.169.254', family: 4 },
      ])) as any);
    await expect(
      callOmniRouteChatCompletion(
        [{ role: 'user', content: 'question' }],
        'prod/assistant',
        'assistant',
      ),
    ).rejects.toThrow(/must not point/);
    expect(fetchSpy).not.toHaveBeenCalled();

    (dns.lookup as jest.Mock).mockImplementation(
      ((_hostname: string, _options: any, callback: any) =>
        callback(new Error('ENOTFOUND'))) as any,
    );
    await expect(
      callOmniRouteChatCompletion(
        [{ role: 'user', content: 'question' }],
        'prod/assistant',
        'assistant',
      ),
    ).rejects.toThrow(/could not be resolved safely/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects any model other than the exact configured identifier', async () => {
    process.env.NODE_ENV = 'test';
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/client-model';
    process.env.AI_GATEWAY_URL = 'https://gateway.example.test/v1';
    const fetchSpy = jest.spyOn(global, 'fetch');

    await expect(
      callOmniRouteChatCompletion(
        [{ role: 'user', content: 'question' }],
        'test/fallback-model',
        'assistant',
      ),
    ).rejects.toThrow(/fallback or override model is not allowed/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not follow redirects away from the validated gateway', async () => {
    process.env.NODE_ENV = 'test';
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/client-model';
    process.env.AI_GATEWAY_URL = 'https://gateway.example.test/v1';
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { Location: 'http://169.254.169.254/latest' },
      }),
    );

    await expect(
      callOmniRouteChatCompletion(
        [{ role: 'user', content: 'question' }],
        'test/client-model',
        'assistant',
      ),
    ).rejects.toThrow(/redirects are not permitted/);
    expect((fetchSpy.mock.calls[0][1] as RequestInit).redirect).toBe('manual');
  });

  it('does not settle usage when the response has no assistant text', async () => {
    process.env.NODE_ENV = 'test';
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/client-model';
    process.env.AI_GATEWAY_URL = 'https://gateway.example.test/v1';
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [], usage: { prompt_tokens: 10 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const onUsage = jest.fn().mockResolvedValue(undefined);

    await expect(
      callOmniRouteChatCompletion(
        [{ role: 'user', content: 'question' }],
        'test/client-model',
        'assistant',
        onUsage,
      ),
    ).rejects.toThrow(/did not contain assistant text/);
    expect(onUsage).not.toHaveBeenCalled();
  });

  it('sends the configured model and logs token counts without logging prompt text', async () => {
    process.env.NODE_ENV = 'test';
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/client-model';
    process.env.AI_GATEWAY_URL = 'https://gateway.example.test/v1';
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
