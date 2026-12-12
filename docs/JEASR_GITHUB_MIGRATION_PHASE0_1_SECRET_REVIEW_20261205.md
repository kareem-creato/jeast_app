# JEASR GitHub Migration Phase 0.1 — Historical Connection String Review

## Scope and method

Read-only review of the two findings from commit `ee00fbc3b4ce2208580c4255e62d87687c4819af`, limited to `README.md` and `apps/backend/.env.example`. Repository identity was verified before inspection. Git object contents were captured in process memory; the matching line was never printed. The connection strings, usernames, passwords, hosts, database names, query parameters, and non-reversible fingerprints are intentionally absent from this report.

The connection-string scheme was parsed in memory. Structural placeholder indicators were reduced to booleans. Exact-value current-tree comparison used an in-memory SHA-256 fingerprint that was not emitted. Historical exact-value search supplied each pattern through process stdin to `git grep -l -F -f -`; output was limited to path metadata and counts. The complete scan covered 31 reachable commits and returned no secret values. Current-tree text comparison scanned 586 text files, including local environment filenames, while excluding `.git`, dependency trees, and generated/build/cache directories. This was a targeted check of the two values, not a broad secret audit.

## Findings

| Historical file | Commit | Line | Safe structural observations | Current working tree | Classification |
|---|---|---:|---|---|---|
| `README.md` | `ee00fbc3b4ce2208580c4255e62d87687c4819af` | 1795 | PostgreSQL URL scheme; username/password components present. Username structurally matches a common placeholder marker; password does not match the checked placeholder markers. Address is loopback; database component is specific rather than a generic placeholder. Nearby documentation heading is a variable-specification section. | Exact value found in `README.md` only. | **UNDETERMINED** |
| `apps/backend/.env.example` | `ee00fbc3b4ce2208580c4255e62d87687c4819af` | 1 | PostgreSQL URL scheme; username/password components present. Neither component matches the checked placeholder markers. Address is loopback; database component is specific rather than a generic placeholder. File is an environment example, which alone is not proof that a value is safe. | Exact value found in `apps/backend/.env.example` only. | **POTENTIALLY_REAL_CREDENTIAL** |

The two findings are distinct values. No raw line or surrounding text containing a connection string is reproduced. The loopback indicator suggests a local PostgreSQL configuration, but does not establish whether the credential was ever usable or reused elsewhere. There is no evidence here that it authenticates successfully or is invalid. No authentication attempt was made.

## Historical occurrence results

Exact-value search results, independently for each finding:

| Finding | Commits containing exact value | Distinct paths containing exact value | Paths | Current-tree result |
|---|---:|---:|---|---|
| `README.md` finding | 29 | 1 | `README.md` | Present in `README.md` |
| `.env.example` finding | 29 | 1 | `apps/backend/.env.example` | Present in `apps/backend/.env.example` |

The scan found no other paths for either exact value. No additional distinct credential-like value was investigated or discovered in this narrowly scoped review; no unrestricted history scan was performed. The two occurrence histories overlap in some commits; this report does not sum them as a unique combined commit count.

## Human decision and handling

- A repository owner/security reviewer must determine whether the `.env.example` value was an operational local credential, whether it was ever usable, and whether it was shared or reused. No validity test is authorized or appropriate here.
- The README value remains **UNDETERMINED** because some fields look placeholder-like while the password and database component do not. A human familiar with the documentation's intended example must classify it.
- Because the environment-example finding is **POTENTIALLY_REAL_CREDENTIAL**, treat it as exposed until an authorized owner confirms it was never usable. If it may have been usable, rotate the corresponding local-development PostgreSQL credential through the approved owner process and review any reuse. No rotation or remediation was performed in this audit.
- Keep the repository blocked from push pending human classification and any required rotation/security response. This report does not authorize history rewriting, file edits, secret replacement, or a push.

## Integrity and limitations

Before inspection, identity matched the required baseline: root `C:\jeasr_App\jeasr`, branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, staged count 0, status 364 rows, and the Phase 0 report existed. No remote was contacted, no authentication was attempted, and no Git history or existing report was modified. The only permitted write was this Phase 0.1 report. Final Git counts are recorded in the completion response.

## Push-readiness verdict

**BLOCKED_PENDING_CREDENTIAL_ROTATION**

The repository must not proceed to Phase 1 or any GitHub upload until an authorized human classifies both findings and addresses the potentially real credential if it could have been usable.
