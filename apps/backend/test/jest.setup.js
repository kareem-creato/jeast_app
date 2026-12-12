// Test-only speed setting; production defaults to 12 and rejects values below 10.
process.env.BCRYPT_ROUNDS = '4';

// Non-secret F-13 test configuration. Provider calls are always mocked in tests.
process.env.RESEND_API_KEY = process.env.RESEND_API_KEY || 're_test_only_not_a_real_key';
process.env.RESEND_PROVIDER_ACCOUNT_ID =
  process.env.RESEND_PROVIDER_ACCOUNT_ID || 'resend:v1:test:jeasr-test-account';
process.env.RESEND_FROM =
  process.env.RESEND_FROM || 'JEASR Test <onboarding@resend.dev>';
process.env.RESEND_TIMEOUT_MS = process.env.RESEND_TIMEOUT_MS || '5000';
