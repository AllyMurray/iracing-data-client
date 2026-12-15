# Releases

The release workflow prepares version changes on a branch. Publishing happens
only after those changes are merged into `main` and ordinary CI passes on that
exact merged commit. The workflow never pushes a version commit directly to
`main`.

## Prepare and merge a release

1. Merge SDK changes with their Changesets. Runtime dependency changes also
   receive an automatic patch Changeset.
2. The `release` workflow versions the package, updates the changelog and
   lockfile, and tests the candidate tarball.
3. Open the release PR using the link in the workflow's job summary. The current
   repository settings prevent the Actions token from creating PRs itself.
4. Let the release PR pass normal CI, then merge it. Squash merges are supported.
5. The next release run saves the exact tarball and commit as a recovery
   artifact, waits for CI on the merged commit, pushes the package tag, publishes
   to npm with provenance, and creates the GitHub release.

Preparing a release does not publish a package or push a release tag. Documentation
deployments use a commit already on `main`.

## Integration credentials

Release integration tests use the same configuration as the credential keepalive
workflow: the `IRACING_USERNAME` repository variable and the `IRACING_PASSWORD`
and `IRACING_KEEPALIVE_CLIENTS` secrets. The first enabled OAuth client in the
JSON list supplies the client ID and secret. Missing or invalid configuration
fails the release before publication.

To validate these GitHub-hosted credentials without publishing, manually run the
`iRacing Credential Keepalive` workflow with `integration_tests` enabled.

For local runs, `bun run test:integration` continues to load dotenvx configuration
and supports individual `IRACING_CLIENT_ID` and `IRACING_CLIENT_SECRET` values.

## Recover an interrupted publication

Run the `release` workflow on `main` with `recovery_run_id` set to the original
publishing run ID. Recovery verifies and reuses that run's exact tarball. A
version already on npm is reused only when its integrity matches the artifact;
missing tags or GitHub releases are repaired without republishing.

If a merged version needs a fresh publishing run before publication has started,
run the workflow with `publish_existing` enabled. It rejects pending Changesets.
Use artifact recovery for a partial publication rather than rebuilding its
tarball. The two recovery inputs cannot be combined.

Artifacts from the previous publish-before-merge workflow require manual
reconciliation. They cannot be used to publish an unmerged commit through this
workflow.
