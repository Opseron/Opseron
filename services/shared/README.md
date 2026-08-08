# @Opseron/shared

Shared observability utilities used by every backend service.

## Exports

### `createObservabilityRouter(serviceName: string)`

Returns an Express router that mounts:
- `GET /health` — returns `{ status: "ok", service: "<name>", timestamp }`
- `GET /metrics` — returns Prometheus metrics in text format

### `requestMetricsMiddleware(serviceName: string)`

Express middleware that records:
- `http_requests_total` — counter by method, route, status code
- `http_request_duration_seconds` — histogram of request durations

## Usage

Every service uses this pattern:

```typescript
import { createObservabilityRouter, requestMetricsMiddleware } from "@Opseron/shared/observability.js";

app.use(createObservabilityRouter('my-service'));
app.use(requestMetricsMiddleware('my-service'));
```

## Build utilities

This package also provides the shared `build.mjs` script used by all services:

```bash
# In any service package.json:
"build": "node ../shared/build.mjs"
```

The build script uses esbuild to bundle each service into a single ESM file with pino worker threads handled correctly.
