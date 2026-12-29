# Contributing

## Getting Started

1. Fork and clone the repository
2. Use Node.js 24.11 or newer within the 24.x line (`nvm use` reads `.nvmrc`) and install the pinned Bun build: `npm install --global "bun@$(cat .bun-version)"`
3. Install dependencies: `bun install --frozen-lockfile`
4. Copy the example env file: `cp .env.example .env`
5. Fill in your iRacing OAuth credentials (see [OAuth Client Credentials](https://support.iracing.com/support/solutions/articles/31000177790-oauth-client-credentials))

`.bun-version` and both manifests pin the same exact Bun release. Install this
exact npm build; a moving `canary` tag can change native tooling behavior.
The library and `docs-site` remain separate projects with independent `bun.lock`
files. Install docs dependencies with `cd docs-site && bun install --frozen-lockfile`.

Library consumers are supported on Node.js 22 and newer (`>=22.0.0`), including
odd-numbered releases such as 23 and 25. CI runs offline unit tests on Bun and
builds on Node.js 24, then validates installed packages and encrypted environment
compatibility on Node.js 22 and 24 LTS. The matrix is a subset of supported
consumer runtimes. Build, docs and release tools also require Node.js 24.

Bun supplies formatting, source typechecking and `bun:test`. Standalone Oxlint
with oxlint-tsgolint supplies linting on stable Bun.
Standalone tsdown builds ESM/CommonJS and declarations with the TypeScript 6
compiler API. The explicit TS7 native compiler (`@typescript/native`, 7.0.2)
remains available for compatibility checks. The `typescript` dependency is a
TypeScript 6 compatibility alias for tools needing the JavaScript compiler API;
its CLI is `tsc6`. Packed consumer fixtures compile with both versions. Standard
Vite remains for the installed-package browser compatibility checks. Size Limit
has a local patch to resolve plugins from the declaring manifest under isolated
installs; commit that patch with its lockfile entry until upstream adopts the fix.
The tsdown override in [package.json](package.json) pins `rolldown-plugin-dts`.
The release build uses the TS6 `tsc` declaration generator. Installed-package
tests compile the resulting declarations with both TS6 and TS7.

Dependency installation settings live in each project's `bunfig.toml`. Both
projects wait 24 hours before accepting third-party releases, including transitive
dependencies, exact versions and frozen installs. The installation security scanner
also rejects missing publication timestamps. Packages under the owner's
`@http-client-toolkit/*` scope are exempt; their third-party dependencies still wait.
Bun requires explicit package names for this exception. Add new owned packages to
both `minimumReleaseAgeExcludes` arrays before installing them.
The library trusts only the esbuild install script; docs additionally trusts sharp.
Review other scripts before adding them to `trustedDependencies` in the manifest.
Both projects save new dependencies at exact versions. Existing reviewed ranges
remain intentional. Keep both package-manager pins and `.bun-version` equal.
Renovate groups all three Bun declarations and maintains each project’s lockfile.
Run `bun run check:bun-version` and `bun run test:bun-version` when changing pins;
CI checks them before installing dependencies, including release candidates.

`bun install` installs the Husky pre-commit hook. Each commit checks formatting,
lint/types and offline tests through `bun run pre-commit`. Formatting and its
read-only check use identical file scopes. Oxlint preserves the existing
rules, overrides and type-aware checks in `.oxlintrc.json`. Calling its binary
directly avoids recursive script fallback on Bun releases without native lint. Formatting preserves existing style, disables
import/manifest sorting and excludes Changesets changelogs and generated assets.
Run `bun run format:check` before making formatting changes; use targeted
`bun fmt <files>` to avoid unrelated changes. CI sets `HUSKY=0` during releases.

Run `bun run test:dependency-policy` to exercise ranges, exact versions, missing
timestamps, frozen installs and the toolkit exception in both projects against
a local registry, without contacting the iRacing API.

## Environment Variables

### Encrypting with dotenvx (recommended)

Use [dotenvx](https://dotenvx.com) to encrypt your local `.env` file. The
[release and keepalive workflows](#integration-credentials) read their
credentials from GitHub Actions settings.

```bash
# Encrypt your .env file
bunx dotenvx encrypt

# Store the private key in your macOS Keychain
security add-generic-password -a "iracing-data-client" -s "DOTENV_PRIVATE_KEY" -w "$(grep '^DOTENV_PRIVATE_KEY=' .env.keys | cut -d'=' -f2)"
```

Once the key is in your keychain, you can delete `.env.keys` from disk.

To run commands that need env vars, prefix with the key from keychain:

```bash
DOTENV_PRIVATE_KEY=$(security find-generic-password -a "iracing-data-client" -s "DOTENV_PRIVATE_KEY" -w) bun run test:integration
```

To avoid typing the prefix every time, add an alias to your `~/.zshrc`:

```bash
alias iracing-env='DOTENV_PRIVATE_KEY=$(security find-generic-password -a "iracing-data-client" -s "DOTENV_PRIVATE_KEY" -w)'
```

Then just:

```bash
iracing-env bun run test:integration
iracing-env bun run sdk:test
```

### Rotating keys

To rotate your local dotenvx key, re-encrypt the file and update your keychain.

```bash
# Generate a new key pair and re-encrypt all values
bunx dotenvx rotate

# Update the keychain entry
security delete-generic-password -a "iracing-data-client" -s "DOTENV_PRIVATE_KEY"
security add-generic-password -a "iracing-data-client" -s "DOTENV_PRIVATE_KEY" -w "$(grep '^DOTENV_PRIVATE_KEY=' .env.keys | cut -d'=' -f2)"
```

Rotating the local key leaves GitHub Actions unchanged. If the account or
OAuth credentials change, update the corresponding [repository settings](#integration-credentials).

## Scripts

- `bun run build` - Check toolchain consistency and build ESM/CommonJS and TypeScript declarations with `tsdown`
- `bun run dev` - Rebuild the library in watch mode with `tsdown --watch`
- `bun run test` - Run offline unit tests with `bun:test`; append `--watch` for watch mode
- `bun run check` - Check formatting, lint, types and sample sanitisation
- `bun run lint` - Run Oxlint with type-aware rules and type checking
- `bun run format:check` - Read-only formatting check using the same scope as `format`
- `bun run format` - Format source, generator scripts, package checks, and tsdown config with `bun fmt`
- `bun run check:toolchain` - Check the Bun pins and TS7/TS6 compiler setup
- `bun run test:build:size` - Check raw and gzip ESM/CommonJS size budgets against the existing build
- `bun run test:package` - Build, enforce size budgets, pack, and check installed ESM/CommonJS exports, browser bundling, and TS6/TS7 declarations
- `bun run test:package:artifacts` - Check the existing build on the current Node.js runtime without rebuilding
- `bun run test:dependency-policy` - Verify both projects enforce the dependency release-age policy
- `bun run test:audit-policy` - Test audit regression detection and error handling
- `bun run test:release` - Test automatic runtime Changesets, release preparation, and recovery without publishing
- `bun run test:env` - Verify dotenvx v1 encrypted-file compatibility and v2 encryption using synthetic credentials
- `bun run test:integration` - Run integration tests against the live API
- `bun run typecheck` - Run native Bun source typechecking
- `bun run sdk:generate` - Generate the client from API documentation
- `bun run sdk:check-catalogue` - Compare the checked-in API catalogue with iRacing
- `bun run sdk:test` - Test the client with live API calls
- `bun run credentials:keepalive` - Make one authenticated Data API request per enabled OAuth client pair

The package check installs the tarball into a temporary project outside the
checkout, so it requires registry access to install runtime dependencies. Its
client requests use a mock fetch and do not need iRacing credentials. The temporary
project is removed when the check finishes.

The browser check bundles the installed package and fails on unresolved imports
or Node builtin shims. It also verifies the package's `sideEffects: false`
metadata: unused SDK imports disappear and used exports still execute correctly.
Public modules must not perform network requests, register global handlers, or
mutate consumer state at import time. These package checks do not call the live API.

Size Limit checks the emitted SDK code, excluding source maps and external runtime
dependencies: ESM is limited to 185 kB raw / 28 kB gzip, and CommonJS to 225 kB raw /
30 kB gzip. These budgets allow modest growth from the measured 168.1/200.84 kB
raw and 24.66/26 kB gzip baselines. CI checks both builds, and release/recovery
runs check sizes before publication. Review the cause of a size regression before
raising a budget.

`bun run test` excludes
credential-dependent integration tests; `bun run test:integration` loads credentials
through dotenvx and selects the live `*.integration.test.ts` files.

To validate documentation locally, run `bun install --cwd docs-site --frozen-lockfile`
followed by `bun run docs:build`. PR CI runs this docs build separately from the
library checks, using the documentation project's own lockfile.

PR CI audits the library and docs lockfiles against the exact PR base commit,
using current registry advisories for both. Existing findings remain visible in
the job summary, so incremental fixes can merge while other findings remain.
New advisories, newly affected versions, increased severity, or new runtime
exposure fail CI. Registry errors, malformed reports, and missing baseline data
also fail. The comparison uses temporary lockfile copies without installing
packages or running hooks. Reproduce it with
`node scripts/audit-dependencies.mjs . <base-commit-sha>` and
`node scripts/audit-dependencies.mjs docs-site <base-commit-sha>`.

The separate `dependency security` workflow runs full `bun audit` checks for
both projects on main pushes, daily at 07:17 UTC, and on manual dispatch. It
includes development and transitive dependencies. Release and docs deployment
call this workflow and require both audits to pass before starting. Preparation
and publication also audit the versioned library lockfile. Recovery audits
both restored lockfiles. Keep full audits out of required PR checks so
incremental fixes can merge while other findings remain.
Narrowly scoped overrides should explain the affected parent and patched version.

A scoped override currently removes a documentation audit finding:
`postcss-nested` uses `postcss-selector-parser` 7.1.6 or newer. The docs build
validates the parser override. Remove it when the parent package adopts a safe
version itself.

The dotenvx v2 compatibility check uses a public synthetic v1 fixture and a fresh
v2 encryption round trip in a temporary directory. It never loads repository
credentials or connects to the live API. The credential-dependent integration
tests remain a separate release gate.

## Dependency maintenance with Renovate

`renovate.json` manages the root and docs manifests and their independent Bun
lockfiles, both package-manager pins, and GitHub Actions.
Ordinary branches are scheduled between midnight and 06:00 Europe/London, with
two new PRs per hour and no concurrent PR cap, matching comic-vine. Nightly
lockfile maintenance has higher priority than ordinary version updates so
transitive fixes can proceed while other PRs remain open. Maintenance PRs
auto-merge after the required CI checks pass. The schedule gives Renovate a
window for creating update branches.

Third-party npm releases must be at least one day old and have a publication
timestamp, matching Bun's install policy. Owned `@http-client-toolkit/*` releases
skip this delay, but their third-party dependencies still wait at installation.
GitHub Actions, Bun pins, and compatible HTTP toolkit updates have separate
groups. Major upgrades require manual review.
Node types stay on 26.x, the compatibility compiler stays on TS6, and the native
compiler stays on TS7.0.x. A native compiler update also requires reviewing its
explicit version check in `scripts/check-toolchain.mjs`.

Renovate does not change the consumer `engines.node` range, the Node 22/24 CI
matrix, or the Node 24 development runtime. Those remain deliberate decisions.

The Renovate App is active; track updates in the
[Dependency Dashboard](https://github.com/AllyMurray/iracing-data-client/issues/35).
Eligible minor and patch updates auto-merge after required CI passes. Stable
`size-limit` and `@size-limit/file` patches also have a three-day release delay.
Main requires successful `validate (22.x)`, `validate (24.x)`, and `docs` checks
with no bypass actors.
The path-filtered Renovate validation workflow is not a required check on all PRs.

Security alerts create PRs with an additional `security` label outside the
overnight schedule and ordinary PR limits, without waiting for Renovate's
release-age check. They still require review and successful CI.
They do not bypass Bun's strict one-day install policy: a brand-new fix can
produce an artifact/install failure until it ages. Wait and retry the update,
or explicitly review a temporary package-specific exception in the affected
`bunfig.toml`, remove it once the fix has aged, and keep all other
packages covered. Renovate lockfile refreshes are also subject to Bun's policy.
Do not merge an ungenerated lockfile or a PR with an audit regression. Existing
audit findings may remain while incremental fixes merge; publication and docs
deployment wait until both projects have clean full audits.

The `dependency graph` workflow generates an SPDX inventory from each committed
lockfile on PRs and main pushes, without installing dependencies. Main runs
submit both inventories to GitHub using distinct manifest paths and correlators;
PRs only upload artifacts. The inventory reads the committed Bun locks and
includes development and transitive dependencies. Enable the GitHub dependency
graph and Dependabot alerts, and grant Renovate read access to those alerts for
security PRs. Repository workflow files do not change those settings.

Future peer dependency updates widen supported ranges and require manual review.
The Bun version pins are reviewed together, including `.bun-version`. Standalone
tsdown updates join the reviewed build tooling group. Vite is retained for
browser compatibility checks. Unit tests use `bun:test` without Vitest.

Validate configuration changes with the same pinned validator used in CI:

```bash
bunx --package=renovate@44.209.0 renovate-config-validator --strict renovate.json
```

The validator runs in a temporary Bun installation. Keep the repository's
trusted dependency policies unchanged when running it.

For read-only dependency discovery, stage the config and run:

```bash
LOG_LEVEL=debug bunx --package=renovate@44.209.0 renovate --platform=local --dry-run=extract
```

Inspect both Bun lockfile associations, the package-manager pins, and the
workflow dependencies.
A local dry run does not create branches or prove App
onboarding; GitHub dependency lookups may be skipped without an App/token.
Update the validator pin deliberately when adopting new Renovate options.

## Code Generation

The generator reads the endpoint catalogue in `docs/api/index.json` and infers
response schemas from the JSON fixtures in `samples/`. To regenerate the client
offline, run

```bash
bun run sdk:generate
```

This creates:
- Individual service files in `src/[service]/service.ts`
- Type definitions in `src/[service]/types.ts`
- Main export file `src/index.ts`
- HTTP client with authentication in `src/client.ts`

Change generator templates alongside generated code. The generator formats only
the files it writes using the pinned native Bun formatter, so a second generation must
produce no diff. Tests import from `bun:test`. Linting covers both generated
and hand-written code; the few scoped exceptions in `.oxlintrc.json` preserve
existing query coercion, diagnostic fallbacks, and public OAuth code types.
Samples, build outputs, and the independent docs project are excluded from root
linting and formatting.
The packed consumer TypeScript fixture is formatted here but typechecked only
after installation into its temporary project, so `bun run check` also works before
the first library build.

### Checking the API catalogue

Run `bun run sdk:check-catalogue` with the same local credentials as the sample
scraper. It compares the authenticated `GET /data/doc` response with
`docs/api/index.json` in memory. To compare a saved catalogue offline, run
`bun run sdk:check-catalogue --file /path/to/index.json`.

The check reports added and removed endpoints and parameters. It also flags
changes to types, required flags, links, expiry times and notes. It ignores JSON key
order and treats an omitted `required` flag as `false`. Exit code `0` means
the catalogues match, `1` indicates differences and `2` means the comparison
could not run. The command leaves the catalogue, samples and SDK untouched.

The weekly `iRacing Credential Keepalive` workflow runs the check once after
exercising the enabled clients. It reuses a successful login and writes the
report to the Actions job summary. The job fails on differences or errors.
To run it manually, start that workflow with `integration_tests` unchecked.
Pull request CI uses offline examples.

Review reported changes against `/data/doc` before updating `docs/api/index.json`.
Collect real samples for new or changed endpoints, then run `bun run sdk:generate`
and `bun run test`. The catalogue describes request parameters and metadata.
Response fields can change independently, so refresh samples periodically too.

### Refreshing samples

Use the credentials described above for live collection. To refresh just a few
endpoints and check the generated changes, run

```bash
bun run samples:scrape-force --only member.get,results.lap_data
bun run samples:check
bun run sdk:generate
git diff --stat -- samples src
```

Omit `--only` for a full refresh. `bun run samples:scrape-missing` collects only
endpoints with no saved variant. The scraper gets request IDs from live
responses in memory.

Numbered variants such as `member.get_var2.json` refresh automatically. Use a
named variant such as `results.get_var_team_divisions.json` for a real response
that is difficult to request reliably. Both kinds contribute to the generated
schema. A forced refresh leaves named variants intact. Review them separately
when an endpoint changes, and remove cases that no longer need support.

Keep the main capture complete. For large session, season or track lists, a named
variant can contain a subset of complete records from a single sanitised
response. Keep each record's original fields and nested data together. Run
`bun test src/__tests__/sample-responses.test.ts` after generation to check
that validation accepts every example and preserves all its fields.

The scraper uses `lookup.current_season` for the year and quarter. It requests
expanded details for active series and samples the preceding quarter for
historical schedules. Standings use active official series, with separate
choices for team events and supersessions. If the current quarter has no
match, the scraper checks the preceding quarter with the same eligibility
criteria. If neither has a match, it reports the failure and leaves that
endpoint's samples intact. League sessions and standings use a season from
the chosen league. Keep the named league session examples for scheduled and
completed events, partial winner profiles, heats, different weather summaries
and missing track configurations or league images. Named hosted and league
examples also preserve qualifying setups, heat descriptions and pre-session
weather when the latest capture omits them.

For `session.reg_drivers_list`, the scraper tries up to two active spectator
sessions because a session can have an empty driver list. Set
`IRACING_SUBSESSION_ID` to sample a specific active session. Named variants
preserve examples with missing flair data, team registrations and an empty
list. Refresh those separately when you find sessions with the same characteristics.

A targeted lap-data refresh can fetch `results.get` even when its fixture
already exists. Set `IRACING_SUBSESSION_ID` or `IRACING_TEAM_ID` to restrict
lap requests to a specific session or team. If participant lookup
fails, an explicit team ID requests the team's laps for the main event.

Set `IRACING_SEASON_ID` and `IRACING_CAR_CLASS_ID` to request a specific official
standings pair. With just one ID set, the scraper looks for a matching pair
in live data. League requests ignore both overrides.
Without a season override, the scraper samples up to four discovered seasons
for `series.season_schedule` because some seasons have no car restrictions or
qualifying sessions.

The standalone `probe:season-team-standings` command selects official team
series from saved `series.seasons` and `series.season_list` captures, preferring
active seasons. Pass `--season-ids` and `--car-class-ids` together to probe
specific pairs without using the saved catalogue.

[iRacing's third-party guidance](https://support.iracing.com/support/solutions/articles/31000179757-third-party-development-please-review-the-iracing-terms)
requires explicit, affirmative, revocable consent to publish a member's display
name or customer identifier. The scraper and the standings probe use synthetic
names and IDs within each fixture, including member-map keys and repeated
references in owner and winner fields. Session titles and descriptions, hosted
and league heat names and descriptions, setup filenames, league and season
names, team names, custom scoring rules, AI roster names, league rules, about
text and messages can name people absent from a response. The scraper replaces
non-empty values with examples. It also masks account balances, last login
times, signed links, lap download paths and URLs containing customer IDs.
Race statistics, settings, car and track data, and ordinary links retain their
original values. These rules apply only when saving fixtures. The SDK returns
the API's values.

The six driver-stat CSV fixtures keep the source columns and one synthetic row
instead of storing millions of driver records. If a previously populated list
comes back empty, including inside a nested object or array, the scraper keeps
the populated example so the generator can infer the item type. This includes
empty season standings and results pages where the download URL also becomes
null. Other shape changes, such as a removed field, take precedence and save
the new response.

Keep raw responses out of Git. `bun run samples:sanitise` converts existing
fixtures in place without network access. `bun run samples:check` reports
files that would change and runs as part of `bun run check`. Review new fields
and free text for member details before committing. Add any newly identified
fields to `scripts/sample-data.ts` and cover them in the sample tests.

## CI / GitHub Actions

Keep the branch up to date with `main` and wait for the required
[CI checks](.github/workflows/ci.yml) on every PR, including release PRs.
GitHub requires `validate (22.x)`, `validate (24.x)` and `docs`. It also
protects `main` from deletion and force pushes.

### Releases

Add a Changeset with `bunx changeset` for consumer-facing changes. Describe
what changes for callers and any migration steps. Tooling, CI and
contributor documentation alone need no publishing Changeset. Leave the
version, changelog and release tag to the [release workflow](.github/workflows/release.yml).

During preparation, [the runtime comparison](scripts/prepare-runtime-release.mjs)
checks the manifest and locked dependency graph against the latest reachable
`iracing-data-client@*` tag. It covers runtime, optional, peer and transitive
runtime changes, including lockfile-only updates. It reads Bun and historical
pnpm lockfiles and fails if release history or graph data is incomplete.
When needed, it creates `.changeset/auto-runtime-dependencies.md` for a patch.
Changesets combines it with pending manual entries in one release. Add a
manual Changeset for a larger bump.

Follow the [release checklist](RELEASING.md#prepare-and-merge-a-release)
after the SDK changes merge into `main`.

1. **Prepare the version.** After both dependency audits pass, the `release`
   workflow checks for pending version changes. If there are any, it updates
   the version, changelog and lockfile, builds the package and tests the
   packed archive. The live iRacing integration tests must also pass.
2. **Open the release PR.** The workflow pushes a
   `release/changesets-<base-sha>` branch. Use **Open the release pull request**
   in the job summary. Repository settings require a maintainer to open the PR.
   Check the version and changelog and confirm the PR consumes every pending
   Changeset. If more Changesets land on `main`, use the latest preparation
   run's branch to include them in one release. Merge after CI passes.
   Squash merges are supported. Preparation leaves npm and remote tags untouched.
3. **Verify publication.** The next run builds and tests the version on the
   merged commit. It saves the `release-candidate` recovery artifact and waits
   for all three checks from the `main` push on that exact commit. It then
   pushes the `iracing-data-client@<version>` tag, publishes the tested tarball
   to npm with provenance using OIDC and creates the GitHub release.

To exercise preparation and recovery locally, run
`bun run build && bun run test:release` on Node.js 24. The tests use temporary
Git repositories, real Changesets and tarballs, and simulated registry and
GitHub writes. They leave this checkout's version and tags unchanged.

### Documentation deployment

After a successful release job, [Deploy Documentation](.github/workflows/deploy-docs.yml)
audits both projects at the selected commit before deploying to Pages.
Preparation and publication use the triggering commit on `main`. A change
to `docs-site/` or the deployment workflow also triggers deployment without
a package bump. Manual release runs refresh the docs, and recovery selects
the latest `main` to avoid rolling Pages back.

To retry only the docs deployment, run **Deploy Documentation** on `main`.

### Recovering an interrupted release

Use **Actions → release → Run workflow** on `main`. Check the original run
and follow the [recovery guide](RELEASING.md#recover-an-interrupted-publication)
before choosing inputs.

| Where the run stopped | Action |
| --- | --- |
| Preparation failed before the release PR was merged | Fix the cause and run preparation with both inputs unset. |
| The version was merged, publication has not started and no recovery artifact was saved | Confirm `main` contains the intended version and no pending Changesets, then enable `publish_existing`. |
| The publishing run saved a `release-candidate` artifact | Wait for the run to finish, then set `recovery_run_id` to that original publishing run's numeric ID. Leave `publish_existing` off. |

For a partial publication, always use the saved artifact. GitHub retains
`package.tgz`, `release.bundle` and `release.json` together for 90 days.
Recovery verifies the original merged commit, tag and archive integrity,
reruns audits and tests, and checks CI on the same commit. Later commits
on `main` are fine as long as that release commit remains in its history.
If npm already has the identical archive, recovery can complete the GitHub
release without another upload. An expired artifact, conflicting tag,
integrity mismatch or artifact from the old workflow needs manual review.

### Integration credentials

The [release integration tests](scripts/run-integration-tests.mjs) and the
credential keepalive workflow use the same GitHub Actions configuration.

| Repository setting | Value |
| --- | --- |
| Variable `IRACING_USERNAME` | Account email |
| Secret `IRACING_PASSWORD` | Account password |
| Secret `IRACING_KEEPALIVE_CLIENTS` | JSON array of OAuth client pairs, as shown below |

The release tests use the first enabled pair. To verify the GitHub credentials
without publishing, run **iRacing Credential Keepalive** manually with
`integration_tests` enabled. Local `bun run test:integration` loads dotenvx
and accepts individual `IRACING_CLIENT_ID` and `IRACING_CLIENT_SECRET` values.
Keep the local `.env` file and its decryption key out of GitHub Actions.

### Credential keepalive

The weekly [iRacing Credential Keepalive](.github/workflows/iracing-credential-keepalive.yml)
workflow exercises the configured clients and [checks the API catalogue](#checking-the-api-catalogue).
Run `bun run credentials:keepalive` locally for just the credential checks.

For local keepalive runs, put the account credentials and client pairs in
your encrypted `.env` file. In GitHub Actions, enter the JSON array alone
as the `IRACING_KEEPALIVE_CLIENTS` secret, omitting the shell quotes.

```bash
IRACING_USERNAME=your-email@example.com
IRACING_PASSWORD=your-password
IRACING_KEEPALIVE_CLIENTS='[{"name":"project-a","clientId":"client-id-a","clientSecret":"client-secret-a","enabled":true},{"name":"project-b","clientId":"client-id-b","clientSecret":"client-secret-b","enabled":false}]'
```

Each enabled pair requests an OAuth token and makes one authenticated
request to `/data/member/info`. Clients are enabled by default. Set
`enabled` to `false` to skip a pair.

## Pull Requests

1. Create a feature branch from `main`
2. Make your changes
3. Run `bun run check`, `bun run typecheck`, `bun run test`, and `bun run test:package`; regenerate the SDK when changing templates and build the docs when changing documentation
4. For consumer-facing code changes or dependency changes requiring more than an automatic patch, add a Changeset: `bunx changeset`
5. Open a Pull Request
