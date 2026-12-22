# Metrics

The channel that draws **real-time resource metrics** — CPU, memory, network and disk — as live charts in
**[Kwirth](https://kwirthmagnify.dev)**.

It reads straight from the kubelet/cAdvisor of your nodes through Kwirth's built-in `metrics` provider, so
there is **no Prometheus** (or any other scraping stack) to install. Pick a scope — a namespace, a
controller's pods, specific pods or a single container — choose the metrics, and the charts start filling.

> **Kwirth** is an open-source Kubernetes observability and operations tool: logs, metrics, events and more,
> in real time, extended with plugins like this one.
> Website: **https://kwirthmagnify.dev** · Source: **https://github.com/kwirthmagnify/kwirth**

With Kwirth's OpenTelemetry provider installed, it also draws the **metrics your applications export over OTLP**
(from pods, VMs or anywhere else) in the same tab. Gauges are drawn as their value, counters as a rate per second, and
histograms as their mean, rate and p95. Each service instance is a line, and they can be filtered by service,
namespace and pod.

## What it is for

- **Watching CPU and memory** of a workload while it takes load.
- **Comparing** several namespaces or pods side by side (*merge*), or seeing them as a single total (*aggregate*).
- **A quick current value** of a metric, without a full chart.
- **Seeing what an application does** (requests, latency, queues) next to what it consumes.

It is also the channel Kwirth's **Magnify** opens when you ask for the metrics of a pod or a controller.

## Installing it

From Kwirth: **☰ → Manage extensions → Plugins**, find **Metrics** in the marketplace and install it.

It needs **Kwirth 0.6.155 or later**, and the cluster's `metrics` provider, which ships with the Kwirth core on
Kubernetes. Without a Kubernetes API (ECS, ACI, bare OS) there are no metrics to draw. The `otel` provider is
optional: install it for the OpenTelemetry metrics, and point your applications at
`http://<kwirth>/<rootpath>/provider/otlp` with `OTEL_METRIC_EXPORT_INTERVAL=15000`. The tab's **⋮ → Settings**
shows the exact variables.

## Configuration

The setup dialog picks the metrics (at least one), the depth of the charts (how many samples they keep),
how many charts per row, the sampling interval, and how several objects are drawn: one chart each, merged
into one chart, or aggregated into a single series. Each chart's menu changes its type (line, area, bar,
pie, value, treemap), stacking, labels, legend, and exports its data.

The user guide, with screenshots, lives in the Kwirth documentation:
**https://kwirthmagnify.dev** → Guide → Extensions → Plugins → Metrics.

## Development

```
npm install
node build.mjs          # typechecks, then builds dist/ (front.js, back.js, package.json, README.md)
node watch.mjs          # rebuilds on every change, without typecheck
```

To run it from source, add it to `back/kwirth-dev.json` as `"metrics": "../plugins/metrics/dist"`. With
the watch running, a back change is hot-reloaded by the core; a front change needs a browser reload.

## License

Same as Kwirth — see https://github.com/kwirthmagnify/kwirth.
