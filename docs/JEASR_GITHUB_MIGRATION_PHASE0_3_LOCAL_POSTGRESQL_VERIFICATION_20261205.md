# JEASR GitHub Migration Phase 0.3 — Local PostgreSQL Credential Verification

## Verdict

**BLOCKED_PENDING_REUSE_CONFIRMATION**

The repository owner confirms that the historical connection was intended for a local PostgreSQL installation. Historical metadata supports a loopback endpoint and the PostgreSQL service category, but does **not** establish that the credential was used only locally or was never reused. The local PostgreSQL configuration currently allows listening beyond loopback and contains network host rules. Do not classify either credential as harmless/local-development-only based on intent or endpoint alone. If reuse cannot be ruled out, rotate before GitHub push.

## Scope and methods

This was a read-only review of the two documented findings and relevant non-secret PostgreSQL configuration metadata. The reviewed historical paths were `README.md` at line 1795 and `apps/backend/.env.example` at line 1, in commit `ee00fbc3b4ce2208580c4255e62d87687c4819af`. No connection string or any component was emitted, and no credential fingerprint was created or included. The existing Phase 0/0.1/0.2 reports were not modified.

Repository identity was verified before inspection: root `C:\jeasr_App\jeasr`, branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.

Methods:

- Parsed the historical URL scheme and loopback-vs-nonloopback classification in memory; output was limited to safe booleans and context metadata.
- Inspected the README section heading and adjacent context without displaying the line containing the value.
- Read the variable identifier from the environment template and searched for that identifier in repository source/config paths; no values were displayed.
- Read PostgreSQL configuration metadata only: effective configured port and listening mode from `postgresql.conf`; aggregate rule types, network-scope categories, and authentication method from `pg_hba.conf`. No database connection/authentication or firewall query was made.
- Did not inspect unrelated user files or credentials, test connectivity, or contact a remote/provider.

## Findings by historical path

| Finding | Safe historical evidence | Non-secret repository context | Classification | Confidence |
|---|---|---|---|---|
| `README.md:1795` | PostgreSQL scheme; address classified as loopback. | Located under an “Exhaustive Variables Specification” heading. Nearby text does not explicitly state local-only or development-only use. | **LOCAL_ENDPOINT_BUT_CREDENTIAL_REUSE_UNKNOWN** | High for PostgreSQL/loopback endpoint; low for credential scope |
| `apps/backend/.env.example:1` | PostgreSQL scheme; address classified as loopback. Username/password components were present in prior redacted structural inspection; no value is repeated here. | File is an environment template and declares `DATABASE_URL`. The template name does not prove its value is synthetic. | **LOCAL_ENDPOINT_BUT_CREDENTIAL_REUSE_UNKNOWN** | High for PostgreSQL/loopback endpoint; low for credential scope |

The historical endpoint was local-only in the sense that the URL used a loopback destination. This establishes where that specific URL would direct a client; it does not establish who owns the credential, whether it was valid, or whether the same secret was copied to staging, production, another local installation, or another service.

## Repository configuration references

The backend declares Prisma client and Prisma CLI dependencies. `DATABASE_URL` is referenced by the application and database-oriented scripts/tests. The inspected static CI workflow describes no database service and does not configure a database URL for its static checks. No provider-specific managed database configuration was identified in the reviewed evidence. These facts identify the database technology category, not a credential owner or guarantee of environment isolation.

## Current local PostgreSQL configuration comparison

Safe metadata read from the local PostgreSQL 18 configuration showed:

- Configured port matches the historical URL's port (the numeric value is omitted here as a connection component).
- `listen_addresses` is configured for **all interfaces**, not loopback-only.
- The access-control file has six active rules: two local-socket rules and four TCP host rules. None of the TCP rules is loopback-only; all four use non-loopback network scopes. Authentication method category observed was SCRAM-SHA-256.
- Exact network ranges, user/database selectors, and configuration values are intentionally omitted.
- No firewall, active listener, service-to-data-directory ownership, or account-level relation to the historical credential was established in this phase. No authentication was attempted.

This configuration evidence means the local server is not configured as a loopback-only listener. It does not prove the server was reachable from outside the machine: firewall, service state, network policy, and the actual source ranges were not verified. It does reinforce that the local credential cannot be assumed harmless solely because the historical client URL used loopback.

The current local configuration cannot establish that its role/credential is the same as either historical value. Matching a port or a database technology is insufficient to prove identity; no authentication or database connection was made.

## Exposure assessment and owner confirmation

The owner’s confirmation establishes intended local PostgreSQL use, but does not answer whether the credential was copied or reused. The credential itself is therefore **not safely classifiable as local-development-only**. The same secret appeared in 29 commits for each finding, in one historical path per value, and both exact values were present in their respective current paths according to the Phase 0.1 comparison.

Before push, an authorized owner must confirm through internal credential-management records whether either value was ever active, reused, or made available outside local development. Do not test the credential. If the owner cannot rule out reuse, revoke/rotate through the authorized PostgreSQL administrator process and update approved secret stores without committing values. Production rotation should be considered separately only if evidence shows production reuse; this phase does not establish that production used it.

## Integrity checkpoint

Before this report, branch was `feature/institution-account-flow`, HEAD was `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, staged count was 0, and status counts were 366 rows (190 tracked, 176 untracked). No source/config/environment file was modified, no database authentication or external connection occurred, no previous report was edited, and no Git operation changed refs or index. The only permitted new file is this Phase 0.3 report.

## GitHub push readiness

**BLOCKED_PENDING_REUSE_CONFIRMATION** — intended local use is confirmed, but reuse outside local development cannot be ruled out. Do not push or rewrite history until the owner completes that verification and any indicated rotation is finished.
