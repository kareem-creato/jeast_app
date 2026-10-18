import * as nodemailer from 'nodemailer';
import { EmailService } from './email.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('EmailService SMTP configuration', () => {
  const keys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'] as const;
  let previous: Partial<Record<(typeof keys)[number], string | undefined>>;

  beforeEach(() => {
    previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of keys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('configures a Mailpit-compatible transport without authentication', async () => {
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '1025';
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    process.env.SMTP_FROM = 'Jeasr Dev <no-reply@example.test>';
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'mock-message' });
    const createTransport = nodemailer.createTransport as jest.MockedFunction<typeof nodemailer.createTransport>;
    createTransport.mockReturnValue({ sendMail } as any);

    const service = new EmailService();
    expect(createTransport).toHaveBeenCalledWith({ host: '127.0.0.1', port: 1025, secure: false });
    await service.sendAccountCredentialsEmail({
      to: 'person@example.test', name: 'Test User', username: 'test-user', password: 'test-only',
      code: 'ABCDE12345', institution: 'Test Institution', loginUrl: 'http://localhost/login',
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'person@example.test' }));
  });
});
