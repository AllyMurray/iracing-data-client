---
'iracing-data-client': minor
---

Pace Data API requests by default using response headers, including signed JSON and CSV downloads. Reserve 10% headroom and wait for capacity by default. Set `rateLimit: { pacer: false, throw: true }` to opt out and keep fail-fast cooldown handling. Add configurable quota grouping and upgrade HTTP Client Toolkit to 5.2.0. Use the store’s optional `acquireWithWindow` result to renew expired capacity without charging twice after a delayed write.
