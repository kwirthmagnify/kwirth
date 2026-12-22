# 📊 Metrics (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-metrics`<br>
> **Icon:** 📊<br>
> **Needs:** kwirth 0.6.155 or later (Metrics 0.2.0). Optional: the [OpenTelemetry provider](../providers/otel) (`otel`), for the metrics your applications export.

## Overview

The **Metrics** channel streams **real-time resource metrics** — CPU, memory, network, I/O — for any set of Kubernetes objects, drawn as live charts. It gathers data **directly from cAdvisor/kubelet on your nodes**, so **no Prometheus** (or any scraping stack) is required.

As with every channel, you can build a scope by mixing objects (pods from different namespaces, whole namespaces, or a single container) and kwirth will chart them together.

With the OpenTelemetry provider installed, the same tab also draws the **metrics your applications export** over OTLP: queue sizes, orders processed, request latencies. They come from pods or from anywhere else, such as a VM. See [OpenTelemetry metrics](#opentelemetry-metrics).

## When to use it

- Watch **CPU/memory/network** of a workload in real time.
- Compare several namespaces or pods **side by side** (merge) or as a **single total** (aggregate).
- Get an at-a-glance **current value** without a full chart.
- See what an application is **doing** (requests, latency, queues) next to what it **consumes**, in one tab.

## User guide

1. Resource selector: pick **Cluster → View → objects**, set **Channel = `metrics`**, press **ADD**.
2. Tab **gear ⚙ → Start** to open the configuration.
3. **Select at least one metric** (you can't start without one), choose your drawing options, and **OK**.

## Configuration

![Configure metrics dialog](../../../_media/guide/channel-metrics-setup.png)

| Option | What it does |
|---|---|
| **Depth** | How many values each chart keeps; when full, the oldest drop off (the chart scrolls). |
| **Width** | How many charts to place per row. |
| **Interval** | Refresh interval in **seconds** — kwirth sends new values every *interval*. Lower it for denser, faster-moving charts. |
| **Filter** | Filter the metric list to find metrics quickly. |
| **Metrics list** | Click a metric name to add/remove it. Pick **one or more**. |
| **Aggregate** | With several objects in scope, **sum** their values into a single series. |
| **Merge** | Instead of aggregating, show each object's value for the same metric **in the same chart**. |
| **Stack** | When merging, **stack** the series (otherwise they overlay). |
| **Chart** | Chart type: **Line**, **Area**, **Bar** or **Value**. |
| **Set as default** | Remember these options for next time. |

### The `kwirth_*` convenience metrics

Besides the raw cAdvisor metrics, kwirth adds ready-made ones. They come in two families: **container-scope** (computed over **all objects in scope**) and **cluster-scope** (whole-cluster figures).

**Container-scope** (`kwirth_container_*`):

| Metric | Meaning |
|---|---|
| `kwirth_container_cpu_percentage` | % CPU used by objects in scope |
| `kwirth_container_memory_percentage` | % memory used |
| `kwirth_container_transmit_percentage` | % network sent |
| `kwirth_container_receive_percentage` | % network received |
| `kwirth_container_transmit_mbps` | network **sent**, Mbps |
| `kwirth_container_receive_mbps` | network **received**, Mbps |
| `kwirth_container_write_mbps` | disk **write**, Mbps |
| `kwirth_container_read_mbps` | disk **read**, Mbps |
| `kwirth_container_random_counter` / `_random_gauge` | test values only |

**Cluster-scope** (`kwirth_cluster_*`):

| Metric | Meaning |
|---|---|
| `kwirth_cluster_total_pods` | total number of pods in the cluster |
| `kwirth_cluster_pods_percentage` | % of pod capacity in use |
| `kwirth_cluster_memory_percentage` | % of cluster memory in use |
| `kwirth_cluster_cpu_percentage` | % of cluster CPU in use |

A cluster-scope metric is **one value for the whole cluster**, whatever objects you selected. That's why it is always drawn as a **single series named `Cluster`**, never one series per namespace or pod — with or without Aggregate, with or without Merge. Use it as a reference next to your objects: for example, your namespace's CPU and the cluster's CPU in the same tab.

## Drawing options — Aggregate vs Merge vs Stack

These three decide how **multiple objects** are drawn for the **same** metric:

- **Aggregate** → one series = the **sum** of all objects.
- **Merge (overlay)** → one chart, **one series per object**, drawn on top of each other.
- **Merge + Stack** → one chart, one series per object, **stacked** so the top edge is the total.

## Visualization examples

A single Metrics tab can mix **different chart types at once** — build a real dashboard where each metric is drawn the way that suits it best:

![Metrics dashboard — five metrics, five chart types](../../../_media/guide/channel-metrics-dashboard.png)

*One tab, five metrics, five chart types, over three namespaces merged: **Line** (container CPU), **Area** (container memory), **Bar** (network sent), **Pie** (network received, each namespace's share) and **Value** (cluster CPU, a single `Cluster` series). Change any chart's type from its ⋮ menu — see [Per-chart options](#per-chart-options-menu).*

The individual chart types and drawing modes, one by one. All examples below chart `kwirth_container_cpu_percentage` across three namespaces (`default`, `kube-system`, `monitoring`).

**Line — merged (overlay).** One line per namespace:

![Metrics — line, merged](../../../_media/guide/channel-metrics-line.png)

**Area — aggregated.** The three namespaces summed into a single area:

![Metrics — area, aggregated](../../../_media/guide/channel-metrics-aggregate.png)

**Area — merged + stacked.** One area per namespace, stacked to show the total:

![Metrics — area, merged and stacked](../../../_media/guide/channel-metrics-merge.png)

**Bar — merged + stacked.** Same data as stacked bars per interval:

![Metrics — bar, stacked](../../../_media/guide/channel-metrics-bar.png)

**Value.** No chart — just the current number per object:

![Metrics — value](../../../_media/guide/channel-metrics-value.png)

> **Tip:** to see a full moving chart quickly, lower the **Interval** (e.g. `3`) so the **Depth** fills in seconds instead of minutes.

## Per-chart options (⋮ menu)

The options in the setup dialog apply to **all** charts. But **each chart also has its own ⋮ menu**, next to its title, so you can tweak one chart without touching the rest:

![Per-chart menu](../../../_media/guide/channel-metrics-chartmenu.png)

| Option | What it does |
|---|---|
| **Line / Area / Bar / Pie / Show value / Tree map** | Change **this chart's** type only (note there are more types here than in the setup dialog — e.g. **Pie** and **Tree map**). |
| **Stack values** | Stack this chart's series (available when the chart has several series). |
| **Show tooltip** | Toggle the hover tooltip. |
| **Show labels** | Toggle value labels on the chart. |
| **Show legend** | Toggle the series legend. |
| **Set default** | Save this chart's look as the default for new charts. |
| **Export data** | Download this chart's data. |
| **Remove chart** | Remove just this chart from the tab. |

So you can, for example, keep most metrics as lines but switch one to a **Pie** or **Tree map**, or export a single chart's data without affecting the others.

## Filtering the charts

The bar at the top of the tab, above a line that separates it from the charts, filters what is drawn, as the bar of the [Log](log?id=filtering-the-lines) channel does:

| Filter | What it does |
|---|---|
| **Source** | **Kubernetes** (the cAdvisor series) and **OpenTelemetry** (the sources of the [OpenTelemetry metrics](#opentelemetry-metrics)). Unticking one hides all its series. Enabled when the tab draws metrics of both. |
| **Namespace** | The namespaces of the cAdvisor series. |
| **Controller** | Their controllers, named as in Log (`Deployment/shop`, `StatefulSet/db`, `DaemonSet/fluentd`). A pod without owner is *(no controller)*. |
| **Pod** | Their pods. |
| **Service** | The services of the OpenTelemetry sources (`service.name`). Only in a tab that draws OpenTelemetry metrics. |

- **Unticking hides.** Unticking a value hides its series. A value that appears later shows up ticked.
- **In cascade.** Namespace, Controller and Pod work in cascade: unticking a namespace greys out its controllers and pods, and unticking a controller greys out its pods.
- **As far as the view goes.** A cAdvisor series is what the view of the resource selector chose:
  - with the **namespace** view, a namespace: only **Namespace** is enabled;
  - with the **group** view, a controller: **Namespace** and **Controller**;
  - with the **pod** and **container** views, a pod or a container: all three.
- **Aggregate.** With **Aggregate** there is one series adding up several objects, so the Kubernetes filters are greyed out. The `Cluster` series is never hidden by them.
- **Only their own series.** The Kubernetes filters never touch the OpenTelemetry sources, and **Service** never touches the cAdvisor series. OpenTelemetry is not Kubernetes: a source may be a JBoss on a VM, with no namespace or pod.
- **Not saved.** The filters belong to the tab.

## OpenTelemetry metrics

With the **[OpenTelemetry provider](../providers/otel)** installed, the channel receives every metric that applications export to this kwirth over OTLP. You can draw them like any other metric, alone or next to the cAdvisor ones.

![A tab of OpenTelemetry metrics: two checkout replicas in pods and a billing service on a VM](../../../_media/guide/channel-metrics-otlp.png)

*Four OpenTelemetry metrics, merged: a queue (gauge, as **Area**), the orders processed per second (counter), and the p95 latency and requests per second of a histogram. Each line is a source: two replicas of `checkout` running in pods, and `billing` on a Linux VM.*

### Sending metrics to kwirth

Every OpenTelemetry SDK can export over OTLP/HTTP. Point it at kwirth with these environment variables:

```
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=http://<kwirth-host>:<port><rootpath>/provider/otlp
OTEL_SERVICE_NAME=<your-service>
OTEL_METRIC_EXPORT_INTERVAL=15000
```

- **Protocol and endpoint.** These work as they do for traces and logs: `http/protobuf` or `http/json`, but not gRPC. From inside the cluster, use the kwirth service's address with its root path. See the [OpenTelemetry provider](../providers/otel), which also has the security note: the ingest endpoints ask for no credential.
- **Export interval.** SDKs export metrics every **60 seconds** by default. A tab that draws every 15 seconds would then repeat each value four times, and the line would move in steps. `OTEL_METRIC_EXPORT_INTERVAL=15000` exports every 15 seconds, which matches what the tab draws.
- **Anywhere.** A metric does not need Kubernetes attributes to be shown. An application on a VM, a laptop or another cluster shows up in the same way.

### Choosing them

The setup dialog splits the metrics into **two tabs**, **Kubernetes (cAdvisor)** and **OpenTelemetry**. Each tab says how many metrics it has, so `OpenTelemetry · 0` tells you at a glance that nothing is exporting. With text in **Filter**, each count shows how many match, so you can see when what you are looking for is on the other tab. What you pick on either tab is listed in the chips below:

![The setup dialog on its OpenTelemetry tab, with four metrics picked](../../../_media/guide/channel-metrics-otlp-setup.png)

- A metric is listed from its first point. It leaves the list after **10 minutes** with no new point.
- Each name is the one the application exports. A **histogram** is offered three times, each as its own metric:
  - **(avg)**, the mean;
  - **(rate)**, observations per second;
  - **(p95)**, the 95th percentile.
- Pick from either tab, or from both. A chart's title says `OTLP · <name>` when it is an OpenTelemetry metric.
- While nothing is exporting, or when the provider is not installed, the tab says *No OpenTelemetry metrics received*.

You still have to choose some object in the resource selector to open the tab, even if you only want OpenTelemetry metrics. The objects choose the cAdvisor series. They do not limit the OpenTelemetry ones.

### What is drawn

| OpenTelemetry type | The chart shows |
|---|---|
| **Gauge** | Its value |
| **Up-down counter** (non-monotonic sum) | Its value |
| **Counter** (monotonic sum) | Its **rate per second**, from its last two points. After an application restart, the rate starts again from zero instead of going negative |
| **Histogram** — avg | Mean value over the last interval: (sum difference) / (count difference) |
| **Histogram** — rate | Observations per second over the last interval |
| **Histogram** — p95 | 95th percentile over the last interval, from the bucket differences, interpolated inside the bucket |
| **Exponential histogram** | Only **avg** and **rate**: the provider does not deliver its buckets |
| **Summary** | Not offered: the provider does not deliver its values |

- **Cumulative and delta.** Both temporalities are handled. Cumulative is the default in Java, .NET, Python and Node.js.
- **Time.** Rates use the **times of the points**, not the tab's interval. So the rate is right whatever the two intervals are, and it changes when a new export arrives.
- **First rate.** A rate needs two points. The channel listens all the time, so the rate shows at once when the application was already exporting. If it has just started, the rate shows after its second export.
- **Units.** Units are not converted: a latency in seconds is drawn in seconds (`0.035`).

### Sources

Each line is a **source**: one service instance. Its name is `<service> · <instance>`:

- The **service** is `service.name`, or `unknown_service` when the application does not set one.
- The **instance** is `service.instance.id`. Without it, kwirth uses `k8s.pod.name`, and without that, `host.name`.

So two replicas are two sources, and so is a VM. The attributes of the points are **added up** within each source. For example, the requests of every route and status code make up one value.

The drawing options work as they do with cAdvisor:

- **Merge** puts every source in the same chart.
- **Aggregate** adds up the sources of each service into **one series per service**, named after the service.
- Adding up makes sense for queues, connections, requests or memory. It means nothing for a temperature or a percentage. Use Merge for those.

A source that stops exporting stops being drawn. That happens after **twice its export interval** with no new point, or after 5 minutes if it only ever sent one point. The line ends; it does not stay frozen at its last value.

### Settings and full screen

The **⋮** at the right end of the tab's bar opens the menu. **Settings** shows, read-only, the variables to export metrics to this kwirth, so you can copy them:

![Metrics settings: the variables to export OpenTelemetry metrics here](../../../_media/guide/channel-metrics-settings.png)

The endpoint is this kwirth's address **inside its cluster** (its Service, port and root path). It is worked out by the kwirth that receives the metrics, so it is the same whether you reach the cluster directly or through a router (Bridge or IRIA Ianus). From outside the cluster, use the public address of kwirth's ingress followed by `/provider/otlp`. A kwirth that does not run as a pod shows the address your browser uses instead, as in the capture above.

In full screen, a bar at the top shows the channel, the cluster and its address. The ⋮ moves to a **☰** on that bar. It opens a side menu with the same options and, at its foot, the versions of Metrics and of kwirth.

### Limits

- **What is kept.** Nothing is stored. For each series, the channel keeps its last two points in memory, and forgets the series after 10 minutes with no new point.
- **Series cap.** At most **20,000 series** are kept in memory. Past that, new series are ignored, and the back's log says so once.
- **Cardinality.** Every series reaches the back even when it is added up: an application that exports one histogram per route, method and status code sends hundreds. The cap protects the memory, not the CPU.
- **Many sources.** Without Merge, each source gets its own row of charts. Merge, Aggregate or the Service filter keep a service with many replicas readable.
- **Magnify.** The Metrics that Magnify opens draws only the cAdvisor metrics.

## Admin guide

- **Installing it:** Metrics is a plugin. Install it from **☰ → Manage extensions → Plugins** like any other; uninstalling it removes the channel. It already comes inside the `-readonly` and `-full` images (and the plain image tag), so on those there is nothing to install — see the image variants in [Deployment](../../admin/01-deployment).
- **What it needs:** the data comes from the **[Metrics provider](../providers/metrics)**, which reads the kubelets. It is a requirement: the marketplace will not install this plugin without it, and both come in the `-readonly` / `-full` images. Without a Kubernetes API behind Kwirth (ECS, ACI, a container without a kubeconfig, Helm mode `zero`) there is nothing to draw, so don't install either there.
- **Kwirth version:** Metrics 0.2.0 needs **kwirth 0.6.155 or later**. Parts of it come from the core at runtime: the address shown in **Settings** and the export variables.
- **OpenTelemetry metrics:** install the **[OpenTelemetry provider](../providers/otel)** and the channel picks it up; it is optional, and without it the channel works as before. The channel listens to it all the time, not only while a tab is open, so every exported metric goes through kwirth's back even when no one is looking.
- **Sampling rate:** the cluster-wide metrics read interval is set at deploy (`--metricsinterval`) and can be adjusted per cluster in **☰ → Cluster Settings** (see [Initial configuration](../../admin/02-initial-config)). The per-tab **Interval** above is how often the client refreshes its charts.
- **Permissions:** users need the **`stream`** scope on the target objects (or a higher one: **`cluster`** or **`admin`**) — see [Security & permissions](../../admin/04-security-and-permissions).
  ⚠️ The object filters of a user's key limit the **cAdvisor** metrics, **not the OpenTelemetry ones**. Whoever can start a Metrics tab sees the metrics of every application exporting to this kwirth. The Log channel does the same with OpenTelemetry logs.

## Notes

- Metrics come straight from cAdvisor/kubelet — **no Prometheus needed**. The OpenTelemetry ones come straight from your applications — **no collector needed**.
- A large **Depth** × many charts uses more browser memory; keep it sensible for big scopes.

---

← Back to [Plugins (channels)](index)
