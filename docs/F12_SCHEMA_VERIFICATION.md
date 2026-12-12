# F-12 AUDIT-01 — Disposable Schema Verification

## Purpose

This document describes the manual, opt-in verification system for the F-12
AUDIT-01 remediation. It verifies that the protected F-12 SQL contract, the
dedicated `jeasr_resend_webhook` schema, and the existing Prisma datamodel
verifier remain compatible without changing the protected F-12 SQL, Prisma
schema, migration history, package lockfile, or CI workflow.

## Non-goals

This process does **not**:

- authorize or begin F-12 Phase 2;
- implement a webhook HTTP controller, middleware, or application service;
- configure Resend, Svix, SMTP, or any external provider;
- use production credentials, `.env`, or a persistent PostgreSQL database;
- prove production PostgreSQL behavior;
- prove live Resend webhook delivery;
- modify CI or create an active GitHub Actions workflow.

A successful run is repository/disposable-environment evidence only.

## Pinned image

The harness uses exactly:

```text
pgvector/pgvector:0.8.0-pg16@sha256:a132765ec351c65111b5b675928a3a0515a466a40f97277329db8b8209ad8bc9
```

The human-readable tag `pgvector/pgvector:0.8.0-pg16` is recorded for
reference, but execution is pinned by digest. The image provides PostgreSQL 16
and the `vector` extension. The `pg_trgm` extension is provided by PostgreSQL
contrib in the image.

## Manual execution

From the repository root:

```bash
node apps/backend/scripts/f12-disposable-cluster-harness.js \
  --receipt-out f12-ownership-receipt.json \
  --out f12-verification-result.json
```

`--receipt-out` is mandatory and is written before any Docker mutation. The
receipt contains the run ID, exact container/volume names, container ID once
observed, a random ownership token, and that token's SHA-256. It is the only
authority for stale cleanup after an interruption.

Optional explicit run ID:

```bash
node apps/backend/scripts/f12-disposable-cluster-harness.js \
  --receipt-out f12-ownership-receipt.json \
  --run-id f12-verify-manual-001 \
  --out f12-verification-result.json
```

After an interruption where cleanup handlers could not run:

```bash
node apps/backend/scripts/f12-disposable-cluster-harness.js \
  --cleanup-stale \
  --cleanup-receipt f12-ownership-receipt.json \
  --cleanup-run-id <run-id-from-receipt>
```

Prefixes are used only to discover candidates:

- container prefix: `f12-verify-`
- named volume prefix: `f12pgdata-f12-verify-`

A candidate is deleted only when its Docker labels match the receipt run ID,
verification marker, and ownership-token hash, and when a container ID in the
receipt matches the observed ID. Prefix-only matches, unowned resources, and
`UNKNOWN` inspection states are refused. Every deletion is followed by an
independent absence inspection.

Never reuse a partially completed run. Start a fresh run only after stale
resource removal reports no remaining matching container or volume.

## Prerequisites

- Docker CLI available with exactly one resolvable executable.
- The current Docker context endpoint must be local `npipe://./pipe/...` or a
  verified existing local `unix://` socket. TCP, SSH, and other remotely
  addressable endpoints are refused.
- The Docker daemon must report Linux as its OS type and prove a server version.
- `DOCKER_HOST`, `DOCKER_CONTEXT`, `DOCKER_API_VERSION`, `DOCKER_TLS_VERIFY`, and
  Docker certificate-path variables are stripped from every spawned process;
  every Docker mutation uses the validated executable and `--context` pair.
- Node.js 20 or newer (tested with Node 26).
- The local Docker daemon may pull the pinned image if it is not cached. No
  provider credentials and no `.env` file are read by the harness.
- The existing Prisma CLI installed under `apps/backend/node_modules`.

Docker trust preflight is fail-closed and runs before any create, inspect, or
delete operation.

If `where docker` resolves more than one executable, the harness and verifiers
accept an explicit absolute `--docker-path` (or `F12_DOCKER_PATH` where exposed)
together with `--docker-context`. Selecting that path remains an operator trust
decision: it does not bypass the Docker trust preflight and does not authorize a
harness run by itself.

No `DATABASE_URL` is supplied by the operator. The harness generates a unique
database password and a disposable `DATABASE_URL` bound to loopback.

## Role model

| Role | Attributes | Purpose |
|---|---|---|
| `postgres` | disposable Bootstrap superuser | Creates roles/extensions, executes Stage A and Stage C, owns the public fixture table |
| `jeasr_f12_verify_migration_login` | `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT` | Actual login in disposable `DATABASE_URL`; Prisma replay identity |
| `jeasr_resend_webhook_ingestor` | `NOLOGIN NOINHERIT` | Owner of `jeasr_resend_webhook` and all F-12 objects |
| `jeasr_resend_webhook_login` | `LOGIN NOINHERIT` | Runtime identity used by runtime behavior checks |
| `jeasr_otp_proof_ingestor` | `NOLOGIN NOINHERIT` | Prerequisite role from pre-F-12 OTP migration history |
| `jeasr_otp_recovery_operator` | `NOLOGIN NOINHERIT` | Prerequisite role from pre-F-12 OTP migration history |
| `jeasr_app_role` | `NOLOGIN NOINHERIT` | Prerequisite ordinary application role referenced conditionally by migration history |

Bootstrap grants temporary owner membership with:

```text
SET TRUE, INHERIT FALSE, ADMIN FALSE
```

Bootstrap is the recorded grantor and the only Stage C revoker. Stage C is
attempted whenever Stage A committed, including after a later failure.

## Fixture provenance

The public OTP fixture is applied by
`apps/backend/scripts/apply-f12-public-fixture.js` exclusively from these
unmodified source files, in order:

1. `apps/backend/prisma/migrations/20261127000000_add_otp_recovery_proof_foundation/migration.sql`
2. `apps/backend/prisma/migrations/20261127010000_add_otp_send_fencing/migration.sql`
3. `apps/backend/prisma/migrations/20261127020000_add_otp_provider_message_uniqueness/migration.sql`
4. `apps/backend/prisma/migrations/20261127030000_add_otp_correlation_token/migration.sql`

The loader hashes all four files before applying them and aborts on any hash
drift. It refuses a stale cluster by checking for unexpected pre-existing
public objects. It builds a second, uniquely named disposable database from the
same verified source bytes and derives the expected reference catalog there.
The fixture is then applied to `jeasr_test`, and the loader compares these full
catalog sections:

- `schema` and `table` identity/ownership;
- `columns`, including types, nullability, defaults, and comments;
- `constraints`, including exact predicates and definitions;
- `indexes`, including uniqueness, predicates, expressions, and definitions;
- `triggers`, including exact firing registration and definitions;
- `functions`, including exact definitions, volatility, strictness, and config.

It also retains explicit shape checks for the UUIDv4 correlation format rule,
the identity-immutability and fencing triggers, and their called functions.
The reference database is dropped with `FORCE`, and absence is proven from
`pg_database` before the result may pass.

No fixture DDL is hand-written or duplicated in the repository. This loader is
fixture setup only; it is not a new Prisma migration history.

## Disposable cluster lifecycle

For each run:

1. Validate the Docker executable, context endpoint, and Linux daemon.
2. Write the ownership receipt before any Docker mutation.
3. Inspect the exact container and volume names and require observed `ABSENT`
   for both; `EXISTS` and `UNKNOWN` refuse the run.
4. Allocate a free loopback-only host port.
5. Create a uniquely named container and named data volume from the pinned image
   with ownership labels on both resources.
6. Publish the container port only on `127.0.0.1`.
7. Verify the Docker port binding and the parsed disposable URL are loopback-only
   and target exactly `jeasr_test`.
8. Create only the `jeasr_test` database.
9. Provision only required extensions and prerequisite roles.
10. Apply and validate the exact-source public OTP fixture.
11. Install a temporary DDL evidence trigger to capture the random Prisma shadow
    schema identity and replay-side OTP namespace.
12. Run all phases in the exact order below.
13. Record the container ID into the ownership receipt after creation.
14. Destroy only ownership-proven resources on every exit path.
15. Independently verify that both resources are absent after deletion.

The harness never reuses a cluster. Failed or interrupted runs must be followed
by `--cleanup-stale` and a fresh run ID.

## Stage A/B/C sequence

| Step | Identity | Action |
|---|---|---|
| Stage A | Bootstrap | In-memory parameterization of `<migration_identity>`, then role/schema provisioning and temporary owner membership grant |
| Stage B | `postgres` acting as disposable superuser/public-table owner | Exact approved column grants to the NOLOGIN F-12 owner |
| Pre-replay ACL check | harness | Proves exact SELECT/UPDATE column grants and no runtime OTP privilege |
| Prisma replay | `jeasr_f12_verify_migration_login` via existing `verify:schema-sync` | Replays migration history into the random shadow schema; F-12 objects land in the fixed dedicated schema |
| Pre-Stage-C check | independent verifier | Static, Stage A lifecycle, catalog, and ACL checks |
| Stage C | Bootstrap | Revokes the temporary owner membership |
| Post-Stage-C check | independent verifier | Membership absence, post-Stage-C catalog/ACL, and denied owner `SET ROLE` |
| Strict Stage C gate | harness | Runtime checks run only if Stage A committed, Stage C SQL succeeded, and all three post-Stage-C categories are `PASS` |
| Runtime check | `jeasr_resend_webhook_login` | Positive and negative function paths, append-only audit behavior, constraint-preserving probes, and real direct-DML denials |

If the strict gate fails, `runtime_behavior` is recorded as `NOT_RUN` with the
gate failures preserved. It never becomes `PASS` by inheritance from Prisma,
catalog, or ACL results.

The protected provisioning SQL is never edited. The parameterizer replaces all
six `<migration_identity>` occurrences in memory and refuses an unexpected
placeholder count.

## Existing Prisma verifier

The harness invokes the existing package script unchanged:

```bash
npm run verify:schema-sync
```

The existing verifier remains responsible only for Prisma datamodel parity. A
successful Prisma diff does not imply F-12 catalog or runtime correctness.

The harness records independently:

- Prisma exit code, stdout, and stderr;
- parsed URL host, database, login, and schema metadata with credentials redacted;
- random shadow schema identity captured from DDL evidence;
- replay-side `otp_send_attempts` namespace;
- cleanup signal from the existing verifier;
- authoritative `pg_namespace` enumeration of `jeasr_schema_sync_%` immediately
  after replay and again after DDL evidence removal;
- proof that temporary DDL evidence objects were removed;
- fixed-schema F-12 residue before full cluster destruction.

The cleanup result fails unless both enumerations are authoritative and empty
and the temporary DDL evidence objects are absent. Cleanup warning text is
preserved as evidence but never converts a failed enumeration into a pass.

## Runtime integrity checks

Positive and negative function paths use exact outcome strings, not substring
matching. Real denial statements are executed and must return the expected
SQLSTATE (`42501`, `23505`, or the append-only `0A000`) with the expected message
after a control query proves the connection is usable. Spawn/connection failures
are never treated as authorization denials.

Constraint preservation is proven around each synthetic probe:

- fencing conflicts are induced with a temporary trigger that is always removed;
- the OTP catalog is compared before and after the probe and against the
  source-derived reference catalog;
- correlation-token uniqueness is tested by a real duplicate insert without
  dropping or disabling `otp_send_attempts_correlation_token_uq`;
- the unique index definition is compared before and after the test;
- `MULTIPLE_MATCHING_ATTEMPTS` is recorded as unreachable while the source
  unique index remains enforced.

Temporary sentinel roles used to test `current_user` checks are removed, and
their role and membership absence are proven before the runtime category may
pass.

## Structured output schema

The final result includes all eight categories:

- `static_contract`
- `catalog_invariants`
- `acl_invariants`
- `migration_replay`
- `runtime_behavior`
- `stage_a_lifecycle`
- `stage_c_lifecycle`
- `cleanup`

Each category contains:

```json
{
  "status": "PASS | FAIL | NOT_RUN",
  "evidence": ["..."],
  "failures": ["..."],
  "artifacts": ["..."]
}
```

Rules:

- a missing category is a failure;
- `NOT_RUN` never counts as overall success;
- Prisma diff success cannot imply catalog success;
- catalog success cannot imply runtime success;
- cleanup failure fails the overall result;
- diff and cleanup results are preserved independently;
- overall `PASS` requires all eight categories to be `PASS`.

## Failure and recovery behavior

If any phase fails:

1. Preserve captured evidence.
2. Attempt Stage C if Stage A committed and the database is still accessible.
3. Remove the temporary DDL evidence trigger if installed.
4. Capture final residue evidence.
5. Destroy the container and named volume.
6. Independently verify destruction.
7. Emit the structured result with a non-zero process exit code.

If cleanup cannot be independently verified, the `cleanup` category is `FAIL`
and the overall result is `FAIL`, not `PASS` and not `NOT_RUN`. No follow-up run
may start until ownership-proven stale resource discovery and destruction are
complete.

Signals `SIGINT`, `SIGTERM`, and `SIGHUP` trigger emergency container and volume
removal where the process can run handlers. `SIGKILL`, machine shutdown, or a
crashed Docker daemon cannot guarantee immediate cleanup; use
`--cleanup-stale` before any subsequent run.

## Security and secret isolation

- No `.env` file is read.
- No production `DATABASE_URL` is consumed.
- All run passwords are generated per run.
- The bootstrap password is written to a unique host file with restricted
  permissions/ACL and passed to Docker with `--env-file`.
- Client passwords are written to unique container-local `PGPASSFILE`s through
  stdin and passed only as `PGPASSFILE=<path>`; no password appears in argv.
- Host password files and container PGPASSFILEs are removed, and cleanup fails
  if any removal cannot be confirmed.
- Credentials are redacted from structured evidence.
- Docker endpoint override variables are stripped, and every command is bound to
  the validated executable and context.
- Spawned Docker/CLI processes receive only a small platform environment plus the
  disposable `DATABASE_URL` where required.
- No repository secret, production volume host mount, or provider credential is
  mounted into the container.
- No Resend, Svix, SMTP, or other external provider is contacted.
- Synthetic non-secret OTP-like values are generated with `crypto.randomUUID()`
  and `crypto.randomBytes()`.

## Runtime-only uncertainties

The first authorized local run must capture evidence for:

1. exact Prisma 6.4.0 replay handling of `?schema=<random>`;
2. the replay connection `search_path` where observable;
3. the namespace where unqualified OTP DDL lands;
4. the namespace and properties of fixed-schema F-12 objects;
5. minimum privileges Prisma needs for disposable shadow-schema management;
6. extension privilege behavior on the pinned image;
7. exact `pg_auth_members` option-column behavior;
8. trigger firing order between F-14 fencing/immutability triggers and F-12 updates;
9. dedupe behavior under concurrent duplicate deliveries;
10. every positive and negative runtime path;
11. exact ownership-receipt, label, container-ID, and post-deletion absence evidence;
12. any additional Prisma replay warnings.

Any uncertainty that becomes a failed check fails closed.

## CI boundary

The first implementation is manual local opt-in only. `.github/workflows/ci.yml`
is unchanged and no active workflow is created.

Future CI integration requires all of the following:

- at least three consecutive complete successful disposable runs on unchanged
  protected hashes;
- all eight categories `PASS`;
- independently verified destruction on every run;
- no protected-file hash drift;
- no production secrets or external provider calls;
- static CI remains green after any authorized implementation edit;
- independent reviewer approval;
- explicit user authorization naming the CI boundary and workflow owner.

Until then, CI green status does not imply F-12 schema assurance.

## Phase 2 status

This verification system does not authorize F-12 Phase 2 and does not implement
any webhook application-layer component. Phase 2 remains not authorized.
