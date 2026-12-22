# OpenTelemetry (provider)

> **Type:** Provider (installable)<br>
> **Package:** `@kwirthmagnify/kwirth-provider-otel`

## What it does

The **OpenTelemetry (OTel)** provider turns kwirth into an **OTLP/HTTP receiver**. Any OTel-instrumented service can push **traces, metrics and logs** straight to kwirth — no separate collector needed — and those signals are normalized and delivered to subscribing channels grouped by **space**, with optional service-name filtering.

## When to use it

- Receive **traces / metrics / logs** from instrumented services directly.
- See the traces **live**, with their span waterfall, in the **[Traces](../plugins/traces)** channel.
- See the logs live, with their severity, next to (or instead of) what the containers print, in the **[Log](../plugins/log?id=opentelemetry-logs)** channel.
- Chart the metrics live, next to the cAdvisor ones, in the **[Metrics](../plugins/metrics?id=opentelemetry-metrics)** channel. A gauge is drawn as its value, a counter as its rate per second, and a histogram as its mean, rate and p95. Set `OTEL_METRIC_EXPORT_INTERVAL=15000`: SDKs export metrics every 60 s by default.
- Feed telemetry into **[Pinocchio](../plugins/pinocchio)** / **[Censor](../plugins/censor)** for AI-powered analysis.
- Correlate application telemetry with Kubernetes events in real time.

## Configuration

Point your OTel exporters (OTLP over HTTP, **protobuf or JSON**) at kwirth's endpoints. The path is `/provider/otlp`, not `/provider/otel`, and kwirth's root path, if it has one, goes in front of it:

```
http://<kwirth-host>:<port><rootpath>/provider/otlp/v1/traces
http://<kwirth-host>:<port><rootpath>/provider/otlp/v1/metrics
http://<kwirth-host>:<port><rootpath>/provider/otlp/v1/logs
```

The exporters of the OpenTelemetry SDKs add the `/v1/<signal>` themselves, so what you configure is the base:

```
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=http://<kwirth-host>:<port><rootpath>/provider/otlp
OTEL_SERVICE_NAME=my-service
```

A subscription declares **spaces**, each mapping a `name` to one or more **signals** (`traces` / `metrics` / `logs`) with an optional **services** filter (by the `service.name` resource attribute). See the reference [OpenTelemetry provider](/0.6.31/providers/reference/otel).

## Notes

- Accepts OTLP over HTTP in **protobuf** (`application/x-protobuf`) and **JSON** (`application/json`), gzipped or not, since **0.4.0**. Java, .NET, Python and Go export with `http/protobuf`; Node.js with either. Up to 0.3.3 only JSON was accepted, which in practice meant only Node.js.
- **gRPC** (port 4317) is not accepted: set your exporter to `http/protobuf`, which every OpenTelemetry SDK supports.
- The provider keeps nothing: each signal goes to the channels subscribed at that moment and is forgotten.
- **Metrics:** gauges, sums and explicit-bucket histograms arrive whole. An **exponential histogram** arrives without its buckets (only its count and sum), and a **summary** arrives without its values. So the Metrics channel offers only the mean and rate of the first, and does not offer the second.
- The ingest endpoints ask for **no credential**, so anyone who reaches them can send telemetry. Keep them inside the cluster, off any public ingress, or put an authenticating proxy in front.

---

← Back to [Providers](index)
