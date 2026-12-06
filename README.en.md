# MeteoTrust for Node-RED

Version 0.2.0 adds Android tablet control via HTTP or MQTT: open MeteoTrust/Loxone and turn the screen on/off. HA exposes a separate device; Node-RED provides dedicated nodes. **[Tablet setup and command semantics](TABLET.md#english-quick-setup)**. Weather API credentials are only required for weather features.

[Русский](README.md) · [API docs](https://meteotrust.ru/docs.html)

Five nodes: weather (combined current + hourly forecast), current, hourly, daily and building (smart-building data and weather-based recommendations). A shared account config node stores the API key as Node-RED credentials. Requires Node-RED 4.1+, Node.js 22+, a MeteoTrust API key and API subscription.

Install from your Node-RED user directory with `npm install @meteotrust/node-red`, or `npm install /path/to/meteotrust-node-red-0.2.0.tgz`, then restart. [npm package](https://www.npmjs.com/package/@meteotrust/node-red) · [Node-RED catalog](https://flows.nodered.org/node/@meteotrust/node-red). Once indexed in the catalog, search for `@meteotrust/node-red` under Manage Palette → Install. Catalog indexing is separate from npm publication. To install source directly, use `npm install github:darkssside/node-red-meteotrust`.

Configure the account and location coordinates. The weather/building nodes optionally accept a saved location UUID instead. Input messages trigger requests; the API's data is placed in `msg.payload`. `msg.meteotrust` contains operation, cached, received_at and API meta. Other input properties survive. Errors use standard Catch nodes and never forward raw upstream bodies or credentials. Messages cannot override URL/credentials/location.

Identical requests share an in-flight call and a 10-minute cache per account config. Each successful network request consumes API allowance; local cache hits do not. Use the combined weather node to avoid separate current/hourly/daily requests. A ten-minute interval costs about 4,464 calls in 31 days per query/location. Other screens and integrations share your allowance. HTTP 429 enforces Retry-After (default 600 seconds); no automatic retry loop is started.

Check actual observation/forecast timestamps, not received_at. Current weather older than two hours is rejected. MQTT retained data may outlive the sender: consumers must check freshness. Smart-building decisions are recommendations; equipment safety remains with the local controller.

Examples include combined weather, MQTT publishing and Android tablet commands. Tablet MQTT commands do not call the weather API. Configure broker credentials in Node-RED's standard MQTT node.

Development: `npm ci`, `npm test`, `npm pack --dry-run`, `npm pack`. Tests cover the HTTP client and actual Node-RED runtime with a mocked API. See [publishing](PUBLISHING.md) and [license](LICENSE).
