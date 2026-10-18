import {
  callOmniRouteChatCompletion,
  getOmniRouteModel,
} from './omniroute.client';

const hasApiKey = Boolean(process.env.OMNIROUTE_API_KEY?.trim());
const connectionTest = hasApiKey ? it : it.skip;

describe('OmniRoute live model acceptance (optional)', () => {
  connectionTest(
    'accepts the configured model identifier',
    async () => {
      const answer = await callOmniRouteChatCompletion([
        { role: 'user', content: 'Reply with the single word OK.' },
      ], getOmniRouteModel('assistant'), 'assistant');
      expect(answer).toBeTruthy();
    },
    65_000,
  );
});
