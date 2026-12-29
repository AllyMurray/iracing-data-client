---
'iracing-data-client': minor
---

Update response types and validation using live iRacing data. Validation now preserves requested license and series details, team driver results, race summaries and per-car counts.

When upgrading, check for missing or nullable fields before reading them.

- `member.awards()` can omit `data.custId` even when the request includes a customer ID.
- Team results can omit `custId`, `helmet` and `divisionName`. Use `driverResults` for individual drivers. The `about` and `url` fields from `team.get()` can be null.
- `results.lapData()` can return a null `chunkInfo` and omit `lastUpdated`.
- Historical seasons can omit registration counts and schedule details.
