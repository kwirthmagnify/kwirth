# 🔀 Traces (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-traces`<br>
> **Needs:** the [OpenTelemetry provider](../providers/otel) (`otel`) 0.4.0 or later, installed in the same kwirth; kwirth 0.6.155 or later (Traces 0.1.3).

## Overview

**Traces** shows the OpenTelemetry traces of your applications **as they arrive**. The applications export to
kwirth's OpenTelemetry provider, and the tab shows three things:

- the list of traces;
- the span waterfall of the trace you pick;
- the full detail of the span you pick.

You need no collector, no Jaeger or Tempo and no storage. Point the exporter at kwirth and open the tab.

![A Traces tab: the list, the waterfall of a failed request and the detail of the span that failed](../../../_media/guide/channel-traces.png)

## When to use it

| You want to… | Traces |
|---|---|
| See what a request did across your services, right now | ✅ The waterfall, live |
| Find the request that failed and the span where it failed | ✅ The error mark, *Errors only* and the text box (it searches error messages too) |
| Find the slow requests | ✅ *Min ms*, and sort by duration |
| Look at last week's traces, or search the history | ❌ Nothing is stored: use a tracing backend (Jaeger, Tempo…) for that |

## Sending traces to kwirth

Every OpenTelemetry SDK can export over OTLP/HTTP. Point it at kwirth with three environment variables:

```
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=http://<kwirth-host>:<port><rootpath>/provider/otlp
OTEL_SERVICE_NAME=<your-service>
```

- **Protocol.** `http/protobuf` is the default of Java, .NET, Python and Go. `http/json` is also accepted, with or
  without gzip. gRPC (port 4317) is not.
- **Endpoint.** From inside the cluster, use the address of the kwirth service, including its root path (for example
  `http://kwirth.default.svc:3883/kwirth/provider/otlp`). See the [OpenTelemetry provider](../providers/otel) for the
  details and for the security note: the ingest endpoints ask for no credential.
- **Service name.** `OTEL_SERVICE_NAME` becomes `service.name`. The list shows that name, and the service filters match it.

## Opening one

1. In the resource selector, choose the **Cluster** and the channel **traces**, and press **ADD**.
2. Press **Start**. The start dialog asks which **services** to show:

   ![The start dialog, with three services](../../../_media/guide/channel-traces-setup.png)

   - Type each `service.name` and press Enter after each one.
   - Leave it empty to see the traces of every service.
   - The list goes to the provider: traces of other services never reach the tab.
   - A trace that crosses several services shows only the spans of the ones listed.
3. Press **OK**.

Until something exports, the tab says where to export, with this kwirth's address already filled in:

![The empty tab: the variables to export to this kwirth](../../../_media/guide/channel-traces-empty.png)

## Settings and full screen

The **⋮** at the right end of the tab's bar opens the menu. **Settings** shows the same three variables, read-only,
so you can copy them once traces are already arriving. More settings will go in this dialog.

The endpoint shown is the address of this kwirth **inside its cluster** (its Service, port and root path), worked out
by the kwirth that receives the traces. It is the same whether you reach the cluster directly or through a router
(Bridge or IRIA Ianus). From outside the cluster, use the public address of kwirth's ingress followed by
`/provider/otlp`. A kwirth that does not run as a pod shows the address your browser uses instead.

In full screen, a bar at the top shows the channel, the cluster and its address. The ⋮ moves to a **☰** on that bar,
which opens a side menu with the same options and, at its foot, the versions of Traces and of kwirth.

## The list

One row per trace, newest first:

| Column | |
|---|---|
| **Start** | When its first span started |
| **Root span** | The span with no parent, which is usually the request that came in. *(no root)* while it has not arrived: an application sends its spans when they end, and the root ends last |
| **Duration** | From the earliest start to the latest end of its spans |
| **Spans** | How many have arrived |
| **Services** | The services it crosses, each with its colour |
| **Error** | A red mark when any span ended in error |

A trace keeps growing while its spans arrive: its row updates in place.

The table sorts by any column and its columns can be resized. Above it:

| Control | |
|---|---|
| **All services** | Shows only the traces that cross the services you tick |
| **Errors only** | Shows only the traces with a span in error |
| **Min ms** | Shows only the traces that took at least that long |
| **Pause** | Freezes the screen while the traces keep arriving underneath. The button counts what came in meanwhile (*Resume (12)*); **Resume** shows it all |
| 🗑 | Empties the screen. It keeps receiving |
| **Span, service or attribute** | Searches every span of each trace: its name, its service, its error message, its events and its attribute values. `deadlock` finds the requests that failed with a deadlock |

The tab keeps the last **1000** traces. Past that, it drops the trace that has gone longest without a new span, so a
trace that is still growing is never the one dropped.

## The waterfall and the span detail

Click a trace to see its spans under the list:

- They are laid out as a **tree on a shared time axis**: each span hangs from the span that called it, and its bar
  starts and ends when the span did.
- Each service keeps **its colour** in every trace. A span in error is **red**.
- The chevron folds a branch.
- A span whose parent has not arrived hangs from the top **in italics**, and moves to its place as soon as the parent
  comes in.

Click a span to see its detail on the right:

| | |
|---|---|
| **Service, Kind** | Who produced it, and whether it is a server, client, internal, producer or consumer span |
| **Start, Offset, Duration** | When it started, how long after the start of the trace, and how long it took |
| **Status** | *ok*, *unset* or *error*, with the message of the error |
| **Span id, Parent, Trace id** | The ids, to look the span up elsewhere |
| **Attributes** | What the application recorded: the route, the SQL statement, the status code… Each value can be copied |
| **Events** | What happened during the span (an exception, a retry), with when |
| **Links** | Spans of other traces this one is related to |
| **Resource** | Where it came from: service, pod, namespace, host, SDK |

## Permissions

The channel has its own scope, **`traces$view`**: see the live traces. The `cluster` and `admin` scopes include it. A
key without any of them gets *You don't have permission to see traces* when starting the tab.

Traces can carry personal or sensitive data in their attributes, depending on what your applications record. Give
the scope to whoever may see that.

## Notes

- **Nothing is stored.** Neither the provider nor the channel keep traces: what arrives while no tab is open is lost,
  and closing the tab forgets what it had.
- Without the OpenTelemetry provider installed, starting the tab says so, and how to install it.
- OTLP logs and metrics are not shown here.

---

← Back to [Plugins](index)
