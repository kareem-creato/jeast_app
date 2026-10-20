const autocannon = require('autocannon');
const { PrismaClient } = require('@prisma/client');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { URL } = require('node:url');

const dbUrlRaw = process.env.TEST_DATABASE_URL;
const slug = process.env.AUTH_LOAD_INSTITUTION_SLUG;
const accountCode = process.env.AUTH_LOAD_ACCOUNT_CODE;
const password = process.env.AUTH_LOAD_PASSWORD;
const deviceId = process.env.AUTH_LOAD_DEVICE_ID;

if (!dbUrlRaw || !slug || !accountCode || !password || !deviceId) {
  throw new Error(
    'Set TEST_DATABASE_URL and AUTH_LOAD_INSTITUTION_SLUG, AUTH_LOAD_ACCOUNT_CODE, AUTH_LOAD_PASSWORD, AUTH_LOAD_DEVICE_ID.',
  );
}
const dbUrl = new URL(dbUrlRaw);
const dbName = decodeURIComponent(dbUrl.pathname.replace(/^\//, ''));
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(dbUrl.hostname) ||
  dbName !== 'jeasr_test'
) {
  throw new Error('Load test is restricted to the local jeasr_test database.');
}
const prisma = new PrismaClient({ datasources: { db: { url: dbUrlRaw } } });

const body = JSON.stringify({
  institutionSlug: slug,
  accountCode,
  password,
  deviceId,
});

function percentile(values, percent) {
  if (!values.length) return 'n/a';
  return values.slice().sort((a, b) => a - b)[
    Math.min(values.length - 1, Math.ceil(values.length * percent) - 1)
  ];
}

(async () => {
  let server;
  let target;
  let accountId;
  let originalLastUsedAt;
  const runStartedAt = new Date();
  let portServer;
  try {
    const institution = await prisma.institution.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!institution)
      throw new Error('Institution slug is not present in jeasr_test.');
    const code = await prisma.accountCode.findFirst({
      where: {
        code: { equals: accountCode, mode: 'insensitive' },
        status: 'active',
        institutionId: institution.id,
      },
      select: { accountId: true },
    });
    if (!code?.accountId)
      throw new Error('Active account code is not present in jeasr_test.');
    accountId = code.accountId;
    const deviceIdHash = createHash('sha256').update(deviceId).digest('hex');
    const trustedDevice = await prisma.trustedDevice.findFirst({
      where: {
        accountId,
        institutionId: institution.id,
        deviceIdHash,
        revokedAt: null,
        lastUsedAt: {
          gte: new Date(
            Date.now() - Number(process.env.OTP_TRUST_DAYS || 30) * 86_400_000,
          ),
        },
      },
      select: { id: true, lastUsedAt: true },
    });
    if (!trustedDevice)
      throw new Error(
        'Provide a valid trusted device for this test account to avoid generating OTP email.',
      );
    originalLastUsedAt = trustedDevice.lastUsedAt;

    portServer = net.createServer();
    await new Promise((resolve, reject) =>
      portServer.once('error', reject).listen(0, '127.0.0.1', resolve),
    );
    const port = portServer.address().port;
    await new Promise((resolve) => portServer.close(resolve));
    portServer = undefined;
    const entry = path.join(__dirname, '..', 'dist', 'main.js');
    if (!existsSync(entry))
      throw new Error('Compiled backend missing; run npm run build first.');
    server = spawn(process.execPath, [entry], {
      cwd: path.join(__dirname, '..'),
      env: {
        ...process.env,
        DATABASE_URL: dbUrlRaw,
        NODE_ENV: 'development',
        PORT: String(port),
      },
      stdio: 'ignore',
    });
    target = new URL(`http://127.0.0.1:${port}`);
    const readyBy = Date.now() + 30_000;
    let ready = false;
    while (Date.now() < readyBy && !ready) {
      if (server.exitCode !== null)
        throw new Error(
          'Backend exited before becoming ready. Check its local .env configuration.',
        );
      try {
        ready = (
          await fetch(target.origin, { signal: AbortSignal.timeout(500) })
        ).ok;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    if (!ready)
      throw new Error('Backend did not become ready within 30 seconds.');

    const healthProbeMs = [];
    let healthProbeErrors = 0;
    let probing = true;
    const probeLoop = (async () => {
      while (probing) {
        const probeStarted = Date.now();
        try {
          const response = await fetch(target.origin, {
            signal: AbortSignal.timeout(2_000),
          });
          if (!response.ok) healthProbeErrors += 1;
          await response.body?.cancel();
          healthProbeMs.push(Date.now() - probeStarted);
        } catch {
          healthProbeErrors += 1;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    })();

    let result;
    const startedAt = Date.now();
    try {
      result = await new Promise((resolve, reject) =>
        autocannon(
          {
            url: target.origin,
            connections: 200,
            duration: Number(process.env.AUTH_LOAD_DURATION_SECONDS || 10),
            method: 'POST',
            path: '/auth/login',
            headers: { 'content-type': 'application/json' },
            body,
          },
          (error, summary) => (error ? reject(error) : resolve(summary)),
        ),
      );
    } finally {
      probing = false;
      await probeLoop;
    }
    process.stdout.write(
      [
        `duration_ms=${Date.now() - startedAt}`,
        `connections=${result.connections}`,
        `requests=${result.requests?.total}`,
        `errors=${result.errors}`,
        `timeouts=${result.timeouts}`,
        `latency_p95_ms=${result.latency?.p95}`,
        `latency_max_ms=${result.latency?.max}`,
        `throughput_bytes_sec=${result.throughput?.average}`,
        `health_probe_count=${healthProbeMs.length}`,
        `health_probe_p95_ms=${percentile(healthProbeMs, 0.95)}`,
        `health_probe_max_ms=${healthProbeMs.length ? Math.max(...healthProbeMs) : 'n/a'}`,
        `health_probe_errors=${healthProbeErrors}`,
      ].join('\n') + '\n',
    );
    if (result.errors || result.timeouts || healthProbeErrors)
      process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`autocannon failed: ${error.message}\n`);
    process.exitCode = 1;
  } finally {
    if (server) {
      await new Promise((resolve) => {
        server.once('exit', resolve);
        if (server.exitCode !== null || server.signalCode !== null) resolve();
        else server.kill();
      });
    }
    if (portServer?.listening)
      await new Promise((resolve) => portServer.close(resolve));
    if (accountId) {
      await prisma.loginEvent.deleteMany({
        where: { accountId, createdAt: { gte: runStartedAt } },
      });
      if (originalLastUsedAt) {
        await prisma.trustedDevice.updateMany({
          where: {
            accountId,
            deviceIdHash: createHash('sha256').update(deviceId).digest('hex'),
            revokedAt: null,
          },
          data: { lastUsedAt: originalLastUsedAt },
        });
      }
    }
    await prisma.$disconnect();
  }
})().catch((error) => {
  process.stderr.write(`autocannon failed: ${error.message}\n`);
  process.exitCode = 1;
});
