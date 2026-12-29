---
'iracing-data-client': minor
---

Update response types and validation using live iRacing data. Validation now preserves requested license and series details, team driver results, race summaries and per-car counts.

When upgrading, check for missing or nullable fields before reading them.

- `member.awards()` can omit `data.custId` even when the request includes a customer ID. Recent awards in `member.profile()` can also omit `custId`.
- Team results can omit `custId`, `helmet` and `divisionName`. Use `driverResults` for individual drivers. The `about` and `url` fields from `team.get()` can be null.
- `results.lapData()` can return a null `chunkInfo` and omit `lastUpdated`.
- Both league session methods can omit session IDs and `track.configName`. A weather summary can contain only `maxPrecipRateDesc` and `precipChance`. `league.seasonSessions()` can omit winner details, entry counts and heat settings.
- `league.custLeagueSessions()` now preserves heat settings. Check for missing registration and attendance details, a missing `image` or a null `image.largeLogo`. `league.getPointsSystems()` can omit `seasonId`.
- Historical seasons can omit registration counts and schedule details. In `series.seasons()`, a track configuration can be null and a forecast can omit its weather seed.
