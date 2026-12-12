import {
  callOmniRouteChatCompletion,
  getOmniRouteModel,
} from './omniroute.client';

// A key being exported in the environment must never be enough to turn a
// default `npm test` run into a paid external call. Live acceptance requires
// both an explicit opt-in flag and a configured key.
const liveOptIn =
  process.env.RUN_OMNIROUTE_LIVE_TEST === 'true' &&
  Boolean(process.env.OMNIROUTE_API_KEY?.trim());
const connectionTest = liveOptIn ? it : it.skip;

describe('OmniRoute live model acceptance (optional)', () => {
  connectionTest(
    'accepts the configured model identifier',
    async () => {
      const answer = await callOmniRouteChatCompletion(
        [{ role: 'user', content: 'Reply with the single word OK.' }],
        getOmniRouteModel('assistant'),
        'assistant',
      );
      expect(answer).toBeTruthy();
    },
    65_000,
  );
});
