# 📄 Log (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-log`<br>
> **Icon:** 📄

## Overview

The **Log** channel streams **container logs in real time**. Depending on the [View](../../user/04-selecting-resources) you choose, it aggregates the logs of a whole cluster, one or more namespaces, a controller's pods, specific pods, or a single container — all merged into one live, colour-coded stream.

## When to use it

- Tail what an application is doing **right now**.
- Investigate an incident across **all pods** of a namespace or Deployment at once.
- Follow a **single container** in a multi-container pod.
- Search historical lines from a container's start time.
- See the logs your applications **export with OpenTelemetry** next to what their containers print (see [OpenTelemetry logs](#opentelemetry-logs)).

## User guide

Opening and running a Log channel follows the standard [channel lifecycle](../../user/05-channels):

1. In the [resource selector](../../user/04-selecting-resources) choose your **Cluster → View → …objects**, set **Channel = `log`**, and press **ADD**.
2. On the new tab, click the **gear ⚙ → Start**.

![Tab menu: Start / Pause / Stop](../../../_media/guide/channel-tab-menu.png)

3. Configure the stream (next section) and click **OK**. Lines start flowing:

![Running Log channel](../../../_media/guide/channel-log-running.png)

The running view gives you:

- **Counters** — at the left of the bar, the total of **Lines**, and then **Info**, **Warning** and **Error** (icon and number). Every line falls in exactly one of the three, so they add up to the total: a container line counts as an error if its text contains `ERROR`, as a warning if it contains `WARNING`; an OpenTelemetry log by its severity (ERROR and FATAL are errors, WARN a warning). Anything else is Info.
- **Filters** — **Source**, the Kubernetes ones (**Namespace**, **Controller**, **Pod**) and the OpenTelemetry ones (**Severity**, **Service**, **Trace ID**), described in [Filtering the lines](#filtering-the-lines).
- **Filter box** — show only matching lines; the **`.*`** button enables **regular expressions** and **`Aa`** toggles **case sensitivity**.
- **Timestamps and source names** — each line can show *when* and *which pod/container* produced it.

## Configuration

The first time you **Start** the channel, the **Configure log stream** dialog appears:

![Configure log stream dialog](../../../_media/guide/channel-log-setup.png)

Two switches at the top choose what the tab receives, one source, the other or both (at least one has to be on for **OK**):

| Switch | What it does |
|---|---|
| **Include Kubernetes logs** | Stream what the selected containers print (stdout and stderr). On by default. |
| **Include OpenTelemetry logs** | Also show the logs applications export with OpenTelemetry. On by default; it does nothing when the OpenTelemetry provider is not installed. See [OpenTelemetry logs](#opentelemetry-logs). |

With **Include Kubernetes logs** off no container is streamed: the options below that only make sense for a container (from now on, start time, previous container, follow) and the **Start diagnostics** tab are disabled, and the tab shows only OpenTelemetry logs. *Max messages*, *Show names* and *Add timestamp* still apply.

| Option | What it does |
|---|---|
| **Max messages** | Size of the line buffer kept in memory (e.g. `5000`). |
| **Show names** | Prefix each line with its pod/container name. |
| **Get messages from now on** | Stream only lines produced from this moment. |
| **Get messages from container start time** | Pull history from the given **Start time** (turn on to see *existing* logs, not just new ones). |
| **Get messages of previous container** | Include logs from the container's **previous run** (useful after a crash/restart). |
| **Add timestamp to messages** | Prefix each line with its timestamp. |
| **Follow new messages** | Auto-scroll as new lines arrive. |
| **Set as default** | Remember these options for next time. |

Change the configuration later from the tab's **gear ⚙**.

### Start diagnostics

The dialog has a second tab, **START DIAGNOSTICS**, with advanced options that control **how much** is buffered per pod and **how lines are ordered** — useful when a namespace is very chatty or when interleaving order matters:

![Start diagnostics tab](../../../_media/guide/channel-log-diagnostics.png)

| Option | What it does |
|---|---|
| **Max per Pod messages** | Cap on buffered lines **per pod** (independent of the global *Max messages*), so one noisy pod can't crowd out the rest. |
| **Message sort order** | How incoming lines are ordered in the view: |
| &nbsp;&nbsp;• *Show messages as they arrive* | Print each line the moment it reaches kwirth (lowest latency; order follows arrival, not necessarily production time). |
| &nbsp;&nbsp;• *Keep together messages from the same pod* | Group consecutive lines by pod, so a pod's output stays contiguous. |
| &nbsp;&nbsp;• *Use message time for sorting* | Order lines by their **own timestamp** so multi-pod streams read chronologically (best for correlating events across pods). |

The two switches, *Max messages* and *Show names* at the top apply to **both** tabs.

## OpenTelemetry logs

Many applications do not only print to stdout: they send their logs with an **OpenTelemetry SDK**, with a severity, a trace id and attributes. When the [OpenTelemetry provider](../providers/otel) is installed, the Log channel shows those logs too, mixed in the same stream with what the containers print:

![OpenTelemetry logs in a Log channel](../../../_media/guide/channel-log-otlp.png)

- An OpenTelemetry log carries an **OTLP** mark and its **severity** in brackets, coloured: errors and fatal in red, warnings in amber, debug and trace dimmed.
- With **Add timestamp to messages** on, its time goes first, like a container line, so it sorts with the rest when the stream is ordered by message time.
- Only its text and its severity are drawn. A text of several lines is shown on one, with `⏎` where the line breaks were.
- Nothing is stored: a log is shown if the tab is running when it arrives. While the tab is paused, OpenTelemetry logs are dropped, as container lines are.

### Which logs reach a tab

**Every** OpenTelemetry log kwirth receives reaches every running tab started with *Include OpenTelemetry logs*: receiving them has nothing to do with Kubernetes. The objects selected for the tab choose which containers are streamed, not which OpenTelemetry logs are shown; a log comes from any pod, or from outside the cluster, and the filters narrow them down (see [Filtering the lines](#filtering-the-lines)).

The **Kubernetes attributes of the resource** are optional. When the application sends them, the log gets the names of its namespace, pod and container (shown with *Show names* on):

| Attribute | |
|---|---|
| `k8s.namespace.name` | Optional. |
| `k8s.pod.name` | Optional. |
| `k8s.container.name` | Optional. |

The pod's own name and namespace come from the **downward API**. This is the `env` block of a container that exports its logs to kwirth (change the endpoint to your kwirth's service, port and root path, and the service and container names to yours):

```yaml
env:
  - name: K8S_NAMESPACE
    valueFrom:
      fieldRef:
        fieldPath: metadata.namespace
  - name: K8S_POD
    valueFrom:
      fieldRef:
        fieldPath: metadata.name
  - name: OTEL_EXPORTER_OTLP_PROTOCOL
    value: http/protobuf
  - name: OTEL_EXPORTER_OTLP_ENDPOINT
    value: http://kwirth.default.svc:3883/kwirth/provider/otlp
  - name: OTEL_SERVICE_NAME
    value: checkout
  - name: OTEL_RESOURCE_ATTRIBUTES
    value: k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD),k8s.container.name=app
```

`$(K8S_NAMESPACE)` and `$(K8S_POD)` are expanded by Kubernetes, so they must be declared **before** `OTEL_RESOURCE_ATTRIBUTES`. If your telemetry already goes through an OpenTelemetry Collector with the `k8sattributes` processor, it adds these attributes for you: send from the Collector to kwirth with its `otlphttp` exporter.

### What each SDK needs

Every SDK reads `OTEL_RESOURCE_ATTRIBUTES`, `OTEL_SERVICE_NAME` and the exporter variables above. What changes is how its logs are switched on:

| Language | What to switch on |
|---|---|
| **Java** | The Java agent exports the logs of Logback, Log4j and java.util.logging over OTLP by default. |
| **.NET** | With the automatic instrumentation, `ILogger` logs are exported by default. In code, `builder.Logging.AddOpenTelemetry(o => o.AddOtlpExporter())`. |
| **Python** | With `opentelemetry-instrument`, set `OTEL_PYTHON_LOGGING_AUTO_INSTRUMENTATION_ENABLED=true` so the `logging` module is exported. |
| **Node.js** | With `@opentelemetry/auto-instrumentations-node`, set `OTEL_LOGS_EXPORTER=otlp`; Winston, Pino and Bunyan logs are sent through it. Node.js can also export `http/json`. |
| **Go** | No automatic instrumentation: create a logger provider with the `otlploghttp` exporter and bridge your logger to it (`otelslog` for `log/slog`). |

Both `http/protobuf` and `http/json` are accepted, gzipped or not; gRPC is not. See the [OpenTelemetry provider](../providers/otel) for the endpoint and its security note: the ingest endpoints ask for no credential.

### Settings and full screen

The **⋮** at the right end of the tab's bar opens the menu. **Settings** shows, read-only, the variables an application needs to export its logs to this kwirth, so you can copy them. The Kubernetes attributes are not among them, being optional: the `env` block above sends them. More settings will go in this dialog.

![Log settings](../../../_media/guide/channel-log-settings.png)

The endpoint shown is the address of this kwirth **inside its cluster** (its Service, port and root path), worked out by the kwirth that receives the logs. It is the same whether you reach the cluster directly or through a router (Bridge or IRIA Ianus). From outside the cluster, use the public address of kwirth's ingress followed by `/provider/otlp`. A kwirth that does not run as a pod shows the address your browser uses instead.

In full screen, a bar at the top shows the channel, the cluster and its address. The ⋮ moves to a **☰** on that bar, which opens a side menu with the same options and, at its foot, the versions of Log and of kwirth.

### Filtering the lines

Between the counters and the filter box, the bar has a filter per field of the lines:

![Filters of the Log channel](../../../_media/guide/channel-log-otlp-filters.png)

| Filter | What it does |
|---|---|
| **Source** | Tick **Kubernetes** (what the containers print), **OpenTelemetry**, or both (*All sources*, the default). Only enabled when the tab was started with both sources. |
| **Namespace** | The namespaces of the container lines received; untick one to hide its lines. |
| **Controller** | The controllers of the pods, as `Kind/name` (`Deployment/shop`, `DaemonSet/kube-proxy`…), read by kwirth from each pod's owner (a Deployment's pod through its ReplicaSet). A pod with no owner is **(no controller)**. |
| **Pod** | The pods of the container lines received. |
| **Severity** | Tick the levels to show, from **TRACE** to **FATAL** (all ticked by default). The severities exporters send are read as their level: `WARNING` is WARN, `Information` is INFO, `CRITICAL` is FATAL… A log whose severity is none of them only shows with every level ticked. |
| **Service** | The `service.name` of the OpenTelemetry logs received; a log without one is **(no service)**. |
| **Trace ID** | Show the logs whose trace id contains what you type (case ignored): every log written while serving one request. |

The value lists fill in with what arrives, and a value that starts arriving later shows ticked. **Namespace**, **Controller** and **Pod** work in cascade: unticking a namespace disables (unticked, greyed out) the controllers and pods whose lines are all in it, and unticking a controller does the same with its pods. Ticking the one above again brings them back as they were.

A filter in use on a Kubernetes field hides the OpenTelemetry logs, and one on an OpenTelemetry field hides the container lines: each source lacks the other's fields. The filters add up, and up to the filter box, which keeps searching the text.

**Namespace**, **Controller** and **Pod** are disabled while no container lines are shown (Kubernetes off in the Start or unticked in **Source**); **Severity**, **Service** and **Trace ID**, while no OpenTelemetry logs are.

## Examples

### Multi-container log stream

Watch **many containers merged into one stream** — e.g. every container in a namespace — and tell them apart by name.

**How to create it:**

1. Resource selector: **Cluster** `inCluster` · **View** `namespace` · **Namespace** `kube-system` · **Channel** `log` · **ADD**. *(For a single multi-container pod instead, use **View** `container`, drill down to the pod and tick its containers.)*
2. Tab **gear ⚙ → Start**.
3. In *Configure log stream* turn **Show names** on (so each line is tagged with its source) and **Follow new messages** on. **OK**.

**What you see:**

![Multi-container log stream](../../../_media/guide/channel-log-running.png)

- Lines from **all containers** are interleaved into a single live stream, each **colour-coded and prefixed** with its pod/container so you can tell who emitted what.
- The **Lines** total and the **Info / Warning / Error** counters aggregate across *every* source in scope.
- Type a term in the **Filter** (enable **`.*`** for regex) to focus on one component across all containers at once.

### Using Start diagnostics

When a namespace is very chatty and you need lines to read **chronologically across pods** (not just in arrival order), use the **START DIAGNOSTICS** tab:

![Start diagnostics options](../../../_media/guide/channel-log-diagnostics.png)

1. Open the tab's **gear ⚙ → Start**, then switch to **START DIAGNOSTICS**.
2. Set **Max per Pod messages** (e.g. `1000`) so one noisy pod can't crowd out the others' buffers.
3. Choose a **Message sort order**:
   - *Show messages as they arrive* — lowest latency, order = arrival.
   - *Keep together messages from the same pod* — group each pod's output.
   - **Use message time for sorting** — order by each line's own timestamp, so a multi-pod stream reads in true chronological order (best for correlating an incident across pods).
4. **OK**. The stream now respects your chosen ordering and per-pod cap.

## Admin guide

- **Install / remove:** **☰ → Manage extensions → Plugins**. Install the **Log** plugin to make the `log` channel appear in the resource selector; remove it to hide it. See [Extending kwirth](../../admin/08-extending-kwirth) for the manager.
- **Permissions:** a user needs streaming scopes on the target objects — typically **`view`** and **`stream`** (and **`filter`** to use the filter box). Restrict *which* logs a user can read with the object filters on their [resources](../../admin/04-security-and-permissions). The OpenTelemetry logs need no other scope, and the object filters do **not** limit them: anyone who can start a Log tab sees every OpenTelemetry log kwirth receives, whatever pod it comes from. If some applications' logs must stay private, do not send them to kwirth, or keep them off the OpenTelemetry provider.
- **OpenTelemetry logs:** install the [OpenTelemetry provider](../providers/otel). It is optional: without it the channel works as always, and the *Include OpenTelemetry logs* switch does nothing.
- **Kwirth version:** Log 0.3.4 needs **kwirth 0.6.155 or later**, which supplies the address shown in **Settings**.
- **Magnify:** the Log that Magnify opens on a pod or a controller shows only that object's Kubernetes logs, never OpenTelemetry logs. Those belong to no container, so they would mix in every application's logs.

## Notes

- What you can stream is bounded by your scopes; if a namespace or container is missing, it's usually a permissions matter.
- Very large `Max messages` values use more browser memory; keep it reasonable for busy namespaces.
- An application that prints its logs **and** exports them with OpenTelemetry shows each one twice, once per source. The OTLP mark tells them apart; untick a **Source**, or start with one of the two switches off, to see only one.
- OpenTelemetry logs are not kept: what was exported before the tab started is not shown, unlike a container's history.

---

← Back to [Extension manuals](../index)
