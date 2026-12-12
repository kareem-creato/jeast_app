# JEASR GitHub Migration Phase 0.2 — Credential Ownership and Rotation Plan

## Verdict

**BLOCKED_PENDING_OWNER_CONFIRMATION**

Repository evidence identifies the service category as PostgreSQL with high confidence, but does not identify the human/service owner, the scope of the credential, whether it is active, or whether it was reused. The README finding remains undetermined and the environment-template finding remains potentially real. Keep the repository blocked from push until the authorized owner classifies both values and performs any necessary rotation. This is a planning report only.

## Scope, identity, and safety

This read-only phase examined only the two reported findings and non-secret repository metadata. It did not print or include connection strings, username/password components, hosts, database names, tokens, or fingerprints. It did not attempt authentication, local or external connectivity, provider sessions, remote Git operations, rotation, or history rewriting.

| Check | Result |
|---|---|
| Root | `C:\jeasr_App\jeasr` |
| Branch | `feature/institution-account-flow` (expected) |
| HEAD | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` (expected) |
| Staged paths at start | 0 |
| Status rows at start | 365 |
| Tracked status rows at start | 190 |
| Untracked status entries at start | 175 |
| Previous Phase 0 report | Present |
| Previous Phase 0.1 report | Present |

## Service-category findings

| Finding | Likely service category | Supporting non-secret evidence | Confidence | Owner identifiable from repository alone? |
|---|---|---|---|---|
| `README.md`, line 1795, commit `ee00fbc3b4ce2208580c4255e62d87687c4819af` | PostgreSQL database connection/configuration; likely a local-development example, but its credential status is **UNDETERMINED** | The scheme is PostgreSQL. Nearby heading documents environment variables. Backend package declares Prisma client/CLI, and source/config references the database configuration variable. Structural review found some placeholder-like indicators but not enough to confirm the entire value is harmless. | **HIGH** for PostgreSQL category; **LOW** for local-example/placeholder ownership | **No** |
| `apps/backend/.env.example`, line 1, commit `ee00fbc3b4ce2208580c4255e62d87687c4819af` | PostgreSQL database connection/configuration; value remains **POTENTIALLY_REAL_CREDENTIAL** | The template declares `DATABASE_URL`; backend uses Prisma. PostgreSQL protocol is present and username/password components do not match the checked generic placeholder markers. An example filename and local-address indicator do not prove the credential is fake or unusable. | **HIGH** for PostgreSQL category; **LOW** for credential ownership/validity | **No** |

No managed database vendor or external provider is named by the reviewed metadata. Do not infer one from the generic database URL format. The repository identifies the technology category, not who owns the database role or whether it is confined to a disposable local instance.

## Owner verification checklist

An authorized JEASR repository/database owner should, without sharing the secret value:

1. Confirm whether each finding is a deliberately synthetic example or was ever a usable database credential.
2. Identify the local PostgreSQL instance and database role through approved administrative records, not by trying the suspected value.
3. Determine whether the role is dedicated to local development, shared with staging, or reused in any other environment.
4. Confirm who administers the role and whether any secret-management or password-rotation records identify its owner.
5. For the README finding, verify the intended placeholder convention and why the non-placeholder-like components appear in the example.
6. For the environment-template finding, establish whether it was copied from a real local configuration or generated as a fixture. Do not treat `.env.example` as inherently safe.
7. If the owner cannot establish that a value was never usable, handle it as exposed and rotate/revoke through the approved PostgreSQL administrator process.

No dashboard, provider, or account was accessed. No validity or revocation state was tested.

## Rotation planning — local PostgreSQL category only

Because the technology category is identified with high confidence, the following generic **local PostgreSQL** checklist is prepared for the authorized owner. It is not provider-specific and is not an instruction to perform changes in this phase.

1. Inventory the role's actual grants and application use through the authorized database owner; do not reuse a superuser identity for application runtime.
2. If the credential could have been usable, revoke/rotate it through the local PostgreSQL administrator process. Avoid publishing the old or replacement value in shell history, logs, tickets, or chat.
3. Use a dedicated least-privilege role limited to the JEASR database and required schema/object operations. Keep owner/migration privileges separate from runtime privileges.
4. Store the replacement only in the approved local secrets mechanism. Configure staging independently using its approved secret store; never commit values into `.env.example` or another tracked file.
5. Verify application configuration by checking only that required variables are present and the intended role identity is selected; do not print resolved URLs or secrets. If an operational connection check is authorized later, use the replacement through the approved environment and avoid logging connection details.
6. Ensure CI consumes secrets through protected secret variables, masks output, and never enables shell tracing for secret-bearing steps.
7. Plan production credential review/rotation separately with its service owner and change window. This audit does not establish that production uses this credential.

No rotation, secret-store update, configuration change, or database operation was performed.

## Git-history remediation plan (design only)

Exact-value comparison covered the 31 commits reachable through local Git refs. Each of the two distinct values occurs in **29 commits and one path**; each value is present in its corresponding current working-tree path. The same 29 commit IDs were returned for both findings, and both paths occur in each listed commit:

| Affected commit | Affected paths |
|---|---|
| `15fdb9a172fb3ec2fce9f0730f922f1ac0ae9838` | `README.md`; `apps/backend/.env.example` |
| `2685d34b89645945021c443959a6844ca30f72db` | `README.md`; `apps/backend/.env.example` |
| `29847f44a5ce51a7e675427c3cb0964adf9343cf` | `README.md`; `apps/backend/.env.example` |
| `34abc41ad77724f5bcb88145073fb39d7746b7a5` | `README.md`; `apps/backend/.env.example` |
| `505cfadd8292b377cc5778d37bb2afdb43672498` | `README.md`; `apps/backend/.env.example` |
| `50dd46f11dbc97da9cb71347dd5b9411ca8dd434` | `README.md`; `apps/backend/.env.example` |
| `55fa46eab2f9c2a92e6072ecf5cf6a6a591fed14` | `README.md`; `apps/backend/.env.example` |
| `587ca79992194405b0621dd2a6d9d7303e2bbaf1` | `README.md`; `apps/backend/.env.example` |
| `62af361243f1a4846703b8f1f3888db5fffa2868` | `README.md`; `apps/backend/.env.example` |
| `6a1588265b11d7961f861eae98aa080ca20690a7` | `README.md`; `apps/backend/.env.example` |
| `70c642d2dd462b895794381b1e80928433c1847d` | `README.md`; `apps/backend/.env.example` |
| `756db2449be39cf79d37725b10366273c77c8e5d` | `README.md`; `apps/backend/.env.example` |
| `772f0b80f3bdfb8591a8c2af3ebc1baa44ba21ed` | `README.md`; `apps/backend/.env.example` |
| `8b0935c4b47eef9a672ee6da5789183c87870ae0` | `README.md`; `apps/backend/.env.example` |
| `8b76efb1075fed4e5b0e4dd988fb10148907005e` | `README.md`; `apps/backend/.env.example` |
| `a097723759868adfa6717b626b1e493d0928f08c` | `README.md`; `apps/backend/.env.example` |
| `a70daa25d1c1387d0e3eb1c72073905f14f2b2e2` | `README.md`; `apps/backend/.env.example` |
| `a742de3c026b4ad0a78567a08b7a3e17950ba092` | `README.md`; `apps/backend/.env.example` |
| `b6582863de694688d11b2dda346db14faf1b1966` | `README.md`; `apps/backend/.env.example` |
| `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` | `README.md`; `apps/backend/.env.example` |
| `bd8fad136dc9a96baa2ec5cce3186e5a86c3f265` | `README.md`; `apps/backend/.env.example` |
| `be8eca37c5518640894c968f8208f4a9ec988954` | `README.md`; `apps/backend/.env.example` |
| `c05d5ab688f4cb750a1464c322ffd7021c638b0a` | `README.md`; `apps/backend/.env.example` |
| `c622dc72976dd75dc8dce205cae526bde33f2cd7` | `README.md`; `apps/backend/.env.example` |
| `cf4a60990b254367f7c66a2b4eeb61612ab33432` | `README.md`; `apps/backend/.env.example` |
| `e42185357e1bc3ac35d8b0472977ed7c1c8b6302` | `README.md`; `apps/backend/.env.example` |
| `e8a46b12852973d16d6cad04f371eba69ac3c0d7` | `README.md`; `apps/backend/.env.example` |
| `ee00fbc3b4ce2208580c4255e62d87687c4819af` | `README.md`; `apps/backend/.env.example` |
| `ff54b1b9dbd436cf4375da49b91b61a8e74df60f` | `README.md`; `apps/backend/.env.example` |

Any future history cleanup would require separate explicit authorization after the owner has classified the values and revoked/rotated any credential that could have been real. A safe eventual plan would be:

1. Freeze publication and preserve an access-controlled forensic copy of the original repository/refs for recovery; record its integrity without exposing secrets.
2. Inventory all local and remote branches/tags and any unpublished refs before choosing the rewrite scope. The search above covered locally reachable Git history only; it did not contact or inspect a remote.
3. Coordinate with every collaborator and downstream consumer. A rewrite changes commit IDs and requires collaborators to stop pushing, preserve work, and re-clone or carefully rebase after the coordinated replacement. Existing forks and other clones may retain the old objects indefinitely.
4. In an isolated authorized clone, remove the two values from all affected paths/history using an approved history-rewrite tool, retaining the same functional documentation with non-secret placeholders.
5. Independently scan rewritten history and current files for the revoked exact values without printing matches; verify refs/tags and repository integrity.
6. Only after owner/security review and a separately approved change window, coordinate any force-push of rewritten refs. Ensure branches and tags are handled consistently; notify collaborators and prevent old clones from reintroducing the original history.
7. Confirm the old credential is revoked before any rewritten history is published. History cleanup does not replace credential rotation and does not guarantee copies/forks have been erased.

No history tool, branch/tag mutation, backup, push, or remote operation was run.

## Unresolved questions

- Who owns/administers the local PostgreSQL role represented by either value?
- Was either value ever active, valid, reused, or copied into another environment?
- Is the README value an intentionally mixed placeholder/example, and what was its intended convention?
- Can the owner establish that the environment-template value was never usable? If not, rotation is warranted.
- What remote branches, tags, forks, and collaborator clones would be affected by any future authorized rewrite? They were not queried because remote access is prohibited.
- Does organizational policy require incident handling for historical credential exposure?

## Final integrity checkpoint

Final check confirmed branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, and 0 staged paths. No source, configuration, environment, or prior report was modified. No remote/provider connection, authentication, database operation, rotation, or history rewrite occurred. The only intended new repository file is this Phase 0.2 report.
