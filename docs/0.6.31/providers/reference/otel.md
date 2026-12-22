# OpenTelemetry (OTel)

The OTel provider turns kwirth into an **OTLP/HTTP receiver**. It exposes three ingest endpoints (traces, metrics, logs) that any OpenTelemetry-compatible exporter can push data to. Received signals are normalized and distributed to subscribing channels grouped by space, with optional service-name filtering.

?> The OTel provider is an **installable provider** — it is not bundled in kwirth core. Install it via the provider management UI or `kwirth-dev.json`.

## What for

  - Receive distributed traces, metrics, and logs from any OTel-instrumented service without deploying a separate collector.
  - Feed observability signals into channels like Pinocchio or Censor for AI-powered analysis.
  - Correlate application telemetry with Kubernetes events in real time.

## Features

  - **Three signal types** — `traces`, `metrics`, `logs`, each on its own endpoint.
  - **OTLP/HTTP in protobuf and JSON** — accepts `Content-Type: application/x-protobuf` and `application/json`, gzipped or not (since 0.4.0; up to 0.3.3, JSON only). gRPC is not accepted: exporters use `http/protobuf`.
  - **Keeps nothing** — each event goes to the channels subscribed at that moment and is forgotten (since 0.4.0; up to 0.3.3 every event stayed in memory and travelled as `all` on every delivery).
  - **Space/service routing** — each space maps to one or more signals; an optional `services` list filters by the `service.name` resource attribute.
  - **Normalized events** — raw OTLP payloads are decoded into typed structs (`IOtelTraceEvent`, `IOtelMetricEvent`, `IOtelLogEvent`) before delivery to channels.

## OTLP endpoints

Configure your OTel exporters to point to (the path is `/provider/otlp`, with kwirth's root path in front if it has one):

```
http://<kwirth-host>:<port><rootpath>/provider/otlp/v1/traces
http://<kwirth-host>:<port><rootpath>/provider/otlp/v1/metrics
http://<kwirth-host>:<port><rootpath>/provider/otlp/v1/logs
```

With the OpenTelemetry SDKs, which add `/v1/<signal>` themselves:

```
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=http://<kwirth-host>:<port><rootpath>/provider/otlp
```

The answer goes in the encoding of the request: `200` accepted, `400` unreadable body (an exporter does not retry it), `500` internal error.

## Subscribing from a channel

```typescript
this.clusterInfo.addSubscriber('otel', this, {
    spaces: [
        { name: 'observability', signals: ['traces', 'metrics', 'logs'] },
        { name: 'alerts', signals: ['logs'], services: ['payment-service'] }
    ]
} as IOtelProviderConfig)
```

Each call to `processProviderEvent` delivers a normalized event typed by signal:

| Signal | Event type | Key fields |
|---|---|---|
| `traces` | `IOtelTraceEvent` | `spans[]` (with `startTimeUnixNano`/`endTimeUnixNano` as strings since 0.4.0), `resource`, `scope` |
| `metrics` | `IOtelMetricEvent` | `dataPoints[]`, `name`, `unit` |
| `logs` | `IOtelLogEvent` | `body`, `severity`, `attributes` |
