---
'iracing-data-client': minor
---

Update response types and validation using live iRacing data. Validation now preserves requested license and series details, team driver results, race summaries and per-car counts.

When upgrading, check for missing or nullable fields before reading them.

- `member.awards()` can omit `data.custId` even when the request includes a customer ID.
- Team results can omit `custId`, `helmet` and `divisionName`. Use `driverResults` for individual drivers. The `about` and `url` fields from `team.get()` can be null.
- `results.lapData()` can return a null `chunkInfo` and omit `lastUpdated`.
- `league.seasonSessions()` now types scheduled and completed sessions. Check for session IDs, winner details, entry counts and heat settings before using them. Both league session methods can omit `track.configName`. `league.custLeagueSessions()` can also omit `image` or return a null `image.largeLogo`.
- Historical seasons can omit registration counts and schedule details.
