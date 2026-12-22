# Traces: a channel plugin for Kwirth

Live OpenTelemetry traces in a [Kwirth](https://kwirthmagnify.dev) tab. Your applications export their traces to
Kwirth's `otel` provider, and this channel shows them **as they arrive**:

- the list of traces;
- for each trace, the span waterfall;
- for each span, its full detail.

It needs no collector, no Jaeger or Tempo, and no storage: point the exporter at Kwirth and open the tab.

- Kwirth: https://kwirthmagnify.dev (source at https://github.com/kwirthmagnify/kwirth)
- License: MIT

## What it shows

- **The trace list.** Each trace shows:
  - its start time;
  - its root span, or *(no root)* while the root has not arrived;
  - its duration;
  - its number of spans;
  - the services it crosses;
  - a mark when any span ended in error.

  The table can be sorted and its columns resized. The text box searches span names, services and attribute values.
- **The waterfall.** Click a trace to see its spans:
  - spans are laid out as a tree on a shared time axis, and each service keeps its own colour;
  - spans in error are drawn in red;
  - branches can be collapsed;
  - a span whose parent has not arrived yet hangs from the top in italics, and moves to its place as soon as the parent comes in.
- **The span detail.** Click a span to see:
  - its kind, status and timing;
  - its ids;
  - its attributes, events and links;
  - the resource it came from (pod, namespace, host…).

  Every value can be copied.
- **Filters.** Filter by service, by errors only, or by a minimum duration.
- **Pause.** Pausing freezes the screen while traces keep arriving underneath. The Resume button counts the traces that came in meanwhile.
- **Clear.** Empties the screen. Reception continues.

The tab keeps the last **1000** traces. Past that limit, the trace that has gone longest without a new span is dropped. A trace that is still growing is never dropped.

## Requirements

- Kwirth with the **OpenTelemetry provider** (`otel`) 0.4.0 or later, installed from the marketplace. Without it, the tab says so when you start it.
- The **`traces$view`** scope on the user's access key (or `cluster` / `admin`).

## Sending traces

Every OpenTelemetry SDK can export over OTLP/HTTP. Point it at Kwirth:

```
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://<your-kwirth>/provider/otlp
OTEL_SERVICE_NAME=<your-service>
```

- **Protocol.** `http/protobuf` (the default of Java, Python, .NET and Go) and `http/json` are both accepted, with or without gzip. gRPC (port 4317) is not.
- **Endpoint.** From inside the cluster, use the address of the Kwirth service, including its root path (for example `http://kwirth.default.svc:3883/kwirth/provider/otlp`).
- **Service name.** `OTEL_SERVICE_NAME` becomes `service.name`. That name is what the trace list shows and what the service filter matches.

## Starting the channel

Start a **Traces** tab on a cluster. The start dialog can restrict the tab to some services. Type the `service.name` values and press Enter after each one. If you leave it empty, the tab shows every service. The list goes to the provider, so traces from other services are never sent to the tab.

## Building

```
npm install
npm run build      # typecheck + bundle into dist/
npm test           # unit tests
```
