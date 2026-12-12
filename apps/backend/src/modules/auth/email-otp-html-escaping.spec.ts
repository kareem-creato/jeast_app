import { EmailService } from './email.service';
import type { ResendSendResult } from './resend-email.adapter';
import type { OtpSendAttemptHandle } from './otp-send-lifecycle';

// REPAIR-002 / PD-01 regression: userName must not inject HTML into OTP email.
const PROVIDER_ACCOUNT_ID = 'resend:v1:test:jeasr-test-account';

function accepted(providerMessageId = 'resend-email-1'): ResendSendResult {
  return { provider: 'RESEND', providerAccountId: PROVIDER_ACCOUNT_ID, providerMessageId, outcome: 'ACCEPTED' };
}

function handle(): OtpSendAttemptHandle {
  return {
    attemptId: 'attempt-1', ownerId: 'owner-1', generation: 2, state: 'SENDING',
    purpose: 'email', subject: 'subject', recipient: 'recipient@example.test',
    aggregateKey: 'aggregate', messageId: 'message@otp.jeasr.local',
    correlationToken: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    providerAccountId: PROVIDER_ACCOUNT_ID, idempotencyKey: 'idempotency-1',
    reservation: {} as any,
  };
}

describe('sendOtpEmail HTML escaping (REPAIR-002 / PD-01)', () => {
  async function htmlFor(userName: string): Promise<string> {
    const send = jest.fn(async () => accepted());
    const lifecycle = { attachProviderMessageId: jest.fn(async () => {}) } as any;
    const service = new EmailService({ send } as any, lifecycle);
    await service.sendOtpEmail('recipient@example.test', '123456', userName, handle());
    expect(send).toHaveBeenCalledTimes(1); // test actual HTML passed to transport mock
    const arg = send.mock.calls[0][0];
    expect(arg.to).toBe('recipient@example.test');
    return arg.html as string;
  }

  it('leaves ordinary names unchanged', async () => {
    const html = await htmlFor('Test User');
    expect(html).toContain('مرحباً <strong>Test User</strong>،');
  });

  it('renders <script> / HTML tags as text, not markup', async () => {
    const html = await htmlFor('<script>alert("x")</script><img src=x onerror=1>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img');
  });

  it('escapes ampersands and quotation marks', async () => {
    const html = await htmlFor(`Tom & "Jerry" 'x'`);
    expect(html).toContain('Tom &amp; &quot;Jerry&quot; &#39;x&#39;');
    expect(html).not.toContain('& "Jerry"');
  });

  it('escapes apostrophes', async () => {
    const html = await htmlFor("O'Brien");
    expect(html).toContain('O&#39;Brien');
  });

  it('single-pass (no double escaping of caller input) + OTP/content preserved', async () => {
    const html = await htmlFor('A & B');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('123456'); // OTP value handling unchanged
    expect(html).toContain('رمز التحقق المؤقت');
    expect(html).toContain('10 دقائق');
    expect(html).toContain('منصة جسر التعليمية');
    expect(html).toContain('<strong>'); // structural markup still present
  });

  it('escapes every untrusted char: & < > " \'', async () => {
    const html = await htmlFor(`&<>"'`);
    expect(html).toContain('&amp;&lt;&gt;&quot;&#39;');
  });
});
