# iRacing Data Client

A TypeScript client for the iRacing Data API with full type safety and automatic OAuth2 authentication.

> **ℹ️ Authentication has been migrated to the new iRacing OAuth2 system.** The legacy email/password authentication has been replaced with OAuth2 client credentials. See the [Authentication guide](https://allymurray.github.io/iracing-data-client/getting-started/authentication/) for details.

- 🏎️ 74 iRacing Data API endpoints across 16 services
- 🔒 OAuth2 authentication with automatic token refresh
- 📝 Full TypeScript support with generated types
- 🔄 Automatic camelCase conversion for JavaScript conventions
- 🎯 Runtime parameter validation using Zod schemas
- ⚡ Automatic request pacing with optional local limits, caching and deduplication
- 🔁 Opt-in retry preset with exponential backoff for transient failures
- 📊 Structured observability events and pending request counts
- 🛡️ Maintenance mode and rate limit detection

**[Documentation](https://allymurray.github.io/iracing-data-client)**

## Installation

Requires Node.js 22 or newer (including odd-numbered releases such as 23 and 25),
or a modern browser environment. CI tests Node.js 22 and 24 LTS with both ESM and
CommonJS. For repository development, use Node.js 24 and the pinned Bun 1.4.4-canary.20261104.1
version.

```bash
npm install iracing-data-client
# or
pnpm add iracing-data-client
# or
yarn add iracing-data-client
```

## Quick Start

You'll need OAuth credentials from iRacing — see [OAuth Client Credentials](https://support.iracing.com/support/solutions/articles/31000177790-oauth-client-credentials) to register.

```typescript
import { IRacingDataClient } from 'iracing-data-client';

const dataClient = new IRacingDataClient({
  auth: {
    type: 'password-limited',
    clientId: process.env.IRACING_CLIENT_ID,
    clientSecret: process.env.IRACING_CLIENT_SECRET,
    username: process.env.IRACING_USERNAME,
    password: process.env.IRACING_PASSWORD,
  },
});

const tracks = await dataClient.track.get();
const member = await dataClient.member.get({ custIds: [123456] });
```

## Rate limiting

The SDK uses iRacing's remaining quota and reset time to pace requests. By default it reserves 10% of the reported limit and waits up to 60 seconds per limit check. This also applies when iRacing returns a signed download link. Retries remain opt-in.

```typescript
const iracing = new IRacingDataClient({
  auth,
  rateLimit: { headroom: 0.15, maxWaitTime: 30_000 },
});
```

Use `rateLimit: { pacer: false, throw: true }` to disable proactive pacing and fail fast during cooldowns. See the [rate limiting guide](https://allymurray.github.io/iracing-data-client/guides/rate-limiting/) for custom quota groups and local stores.

## Services

- **car** - Car assets and information
- **carclass** - Car class data
- **constants** - Categories, divisions, event types
- **driverStatsByCategory** - Driver statistics by category
- **hosted** - Hosted session data
- **league** - League information and standings
- **lookup** - Current season year and quarter, countries, drivers and licenses
- **member** - Member profiles, awards, participation
- **results** - Race results and lap data
- **season** - Season information and race guides
- **series** - Series data and statistics
- **session** - Drivers registered for a subsession
- **stats** - Member statistics and world records
- **team** - Team membership data
- **timeAttack** - Time attack season results
- **track** - Track assets and configuration

See the [API reference](https://allymurray.github.io/iracing-data-client/api/services) for full details.

## Error Handling

```typescript
import { IRacingDataClient, IRacingError } from 'iracing-data-client';

try {
  const data = await dataClient.member.get({ custIds: [123] });
} catch (error) {
  if (error instanceof IRacingError) {
    if (error.isMaintenanceMode) {
      console.log('iRacing is in maintenance mode');
      return;
    }

    console.log(`API Error: ${error.message}`);
    console.log(`Status: ${error.status}`);
  }
}
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, including how to configure secrets with dotenvx and run integration tests.

## License

ISC License - see LICENSE file for details.

## Disclaimer

This is an unofficial client for the iRacing Data API. iRacing is a trademark of iRacing.com Motorsport Simulations, LLC.
