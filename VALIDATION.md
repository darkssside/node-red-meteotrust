# Validation — 0.2.0

Verified 2026-12-07:

- 50 tests passed: weather regression, 5 new nodes in the actual Node-RED runtime, editor definitions, credential fields and importable examples.
- Real local HTTP fixture verifies all command routes, methods, empty bodies, control header, redirects, response size and permission errors.
- Real isolated Aedes MQTT broker verifies all four commands, non-retained QoS 0, tablet isolation, result messages, offline rejection and reconnect without replay.
- Additional transport tests cover stale/retained state, reconnection settings, input validation and sanitization.
- No commands were sent to a user's real tablet. Physical Android / manufacturer-specific power-management behavior remains unverified.

Previous release evidence follows.

# Validation — 0.1.0

Verified 2026-12-06:

- **32 tests passed** with Node.js 26.13.0 and the real Node-RED 5.0.10 runtime: API client, all five node operations, credentials, cache, concurrent request coalescing, HTTP errors, rate limits, stale data, abort/close handling, editor definitions and example flows.
- The initial 30 client/runtime tests also passed with Node-RED 4.1.0 before the two editor/example checks were added.
- All five operations succeeded against the live MeteoTrust API: weather (168 hourly records), current, hourly, daily and smart-building weather. A temporary technical-account key was revoked after the check. Credentials and private responses are not distributed.
- `npm pack --dry-run` verified the publication allowlist. The package has no third-party runtime dependencies.

GitHub CI checks Node.js 22 and 24 using the locked development dependencies. See Actions for the actual run results. No MQTT commands were sent to physical tablets during these checks.

Publication to GitHub, npm and the Node-RED catalog are separate steps. Follow PUBLISHING.md; availability on GitHub does not imply that an npm package already exists.
