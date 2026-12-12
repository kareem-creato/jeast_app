#!/usr/bin/env node
'use strict';

// In-memory parameterization for the protected F-12 provisioning artifact.
// The protected SQL file is never edited and no modified copy is persisted.

const fs = require('node:fs');
const path = require('node:path');

const BACKEND_ROOT = path.resolve(__dirname, '..');
const PROVISIONING_PATH = path.join(
  BACKEND_ROOT,
  'prisma',
  'provisioning',
  'resend-webhook-f12-identities.sql',
);
const PLACEHOLDER = '<migration_identity>';
const VERIFICATION_MIGRATION_ROLE = 'jeasr_f12_verify_migration_login';

const STAGE_MARKERS = {
  stageA: '-- STAGE A - BOOTSTRAP PROVISIONING',
  stageB: '-- STAGE B - DEFiner-side OTP TABLE PRIVILEGE GRANT',
  stageC: '-- STAGE C - BOOTSTRAP CLEANUP (MANDATORY AFTER MIGRATION SUCCESS OR FAILURE)',
  cleanupGate: '-- CLEANUP GATE VERIFICATION CHECKLIST (operator-run; not executed here)',
};

function assertIdentifier(role) {
  if (typeof role !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(role)) {
    throw new Error(`invalid migration role identifier: ${String(role)}`);
  }
  if (role.includes('<') || role.includes('>') || role.includes("'")) {
    throw new Error('migration role identifier contains an unsafe character');
  }
  return role;
}

function parameterizeProvisioning(sourceSql, migrationRole = VERIFICATION_MIGRATION_ROLE) {
  assertIdentifier(migrationRole);
  if (typeof sourceSql !== 'string' || sourceSql.length === 0) {
    throw new Error('provisioning SQL source is empty');
  }
  const occurrences = sourceSql.split(PLACEHOLDER).length - 1;
  if (occurrences !== 6) {
    throw new Error(`expected exactly six <migration_identity> placeholder occurrences, found ${occurrences}`);
  }
  const parameterized = sourceSql.split(PLACEHOLDER).join(migrationRole);
  if (parameterized.includes(PLACEHOLDER)) {
    throw new Error('parameterization did not remove the migration identity placeholder');
  }
  return parameterized;
}

function splitStages(sourceSql) {
  if (typeof sourceSql !== 'string') throw new Error('provisioning SQL source is required');
  const positions = {};
  for (const [name, marker] of Object.entries(STAGE_MARKERS)) {
    const index = sourceSql.indexOf(marker);
    if (index < 0) throw new Error(`provisioning marker missing: ${marker}`);
    positions[name] = index;
  }
  const order = Object.entries(positions).sort((a, b) => a[1] - b[1]).map(([name]) => name);
  const expected = ['stageA', 'stageB', 'stageC', 'cleanupGate'];
  if (JSON.stringify(order) !== JSON.stringify(expected)) {
    throw new Error(`provisioning stage order is unexpected: ${order.join(',')}`);
  }
  return {
    stageA: sourceSql.slice(positions.stageA, positions.stageB),
    stageB: sourceSql.slice(positions.stageB, positions.stageC),
    stageC: sourceSql.slice(positions.stageC, positions.cleanupGate),
  };
}

function buildStageScripts(sourceSql, migrationRole = VERIFICATION_MIGRATION_ROLE) {
  const stages = splitStages(parameterizeProvisioning(sourceSql, migrationRole));
  return {
    migrationRole,
    stageA: stages.stageA,
    stageB: stages.stageB,
    stageC: stages.stageC,
  };
}

function buildStageScriptsFromFile(filePath = PROVISIONING_PATH, migrationRole = VERIFICATION_MIGRATION_ROLE) {
  return buildStageScripts(fs.readFileSync(filePath, 'utf8'), migrationRole);
}

module.exports = {
  PLACEHOLDER,
  VERIFICATION_MIGRATION_ROLE,
  STAGE_MARKERS,
  PROVISIONING_PATH,
  assertIdentifier,
  parameterizeProvisioning,
  splitStages,
  buildStageScripts,
  buildStageScriptsFromFile,
};
