# Providers (data sources)

> **Type:** Providers<br>
> **Managed from:** ☰ → Manage extensions → Providers

## What a provider is

A **provider** is a **data source**. It sits between an external system (the Kubernetes API, a Kafka broker, an OTLP exporter, a business app…) and kwirth's **channels**, and streams events into the platform. Channels **subscribe** to providers; a single provider instance can feed many channels at once.

You rarely interact with a provider directly — instead you pick a **channel** (Log, Metrics, Alert, Censor, Pinocchio…) and it consumes the provider it needs behind the scenes. Providers matter to **admins** who want to bring **new kinds of data** into kwirth or tune how existing data is collected.

Why the indirection?

- **Isolation** — channels aren't coupled to the Kubernetes API or any external system.
- **Efficiency** — one stream per provider is fanned out to all subscribers, so load on the source (e.g. the API server) stays low.
- **Enrichment** — custom providers can inject **external** data (business events, IoT, third-party feeds) into the kwirth ecosystem.

*(For the architecture diagram and the developer API, see the reference [Providers](/0.6.31/providers/index) section.)*

## Built-in providers

**None in a cluster.** The core no longer carries any provider of its own: the two it used to carry, **Events** and **Metrics**, are installable extensions now (below), and come already installed in the images that carry channels. The only one left inside the core is the in-memory log buffer it keeps **outside Kubernetes** (ECS, ACI, a bare host), where there is no container log to read — the [Status](/0.6.31/channels/status) channel shows it in its Log tab.

## Installable provider plugins

Add these from **☰ → Manage extensions → Providers**:

| Provider | What it does | Notes / key config |
|---|---|---|
| **[Events](events)** | Every **change in the Kubernetes API** (an object added, modified or deleted) and the cluster's own **event log**, to the channels subscribed to it. | Feeds Magnify, Topology, Censor, Pinocchio… Comes installed in the `-readonly` / `-full` images and the desktop. |
| **[Metrics](metrics)** | Cluster-wide **resource metrics** read from every node's kubelet/cAdvisor on a configurable interval — no Prometheus. | Feeds Metrics, Magnify, Alert… Comes installed in the `-readonly` / `-full` images and the desktop. |
| **[Business](business)** | External **business data** ingested via HTTP `POST`, routed to channels by **space / type**. | A demonstration provider. Consumed by Censor, Pinocchio. |
| **[Tick](tick)** | Fires a **heartbeat** every few seconds. | Great for testing channel subscriptions; no real config. |
| **[Validating](validating)** | Emits an event whenever the Kubernetes API calls a **Validating webhook** — lets kwirth observe admission decisions. | Register it as a validating webhook target. |
| **[Kafka](kafka)** | Connects to one or more **Kafka** broker sets and distributes topic messages to channels using the same **space/type** routing as Business. | Broker list, topics, credentials. |
| **[OpenTelemetry](otel)** | Turns kwirth into an **OTLP/HTTP receiver** — any OTel-instrumented service can push **traces, metrics and logs** straight to kwirth. | OTLP endpoint/port. |
| **[Syslog](syslog)** | Receives **syslog** messages and streams them into channels. | Listen protocol/port, framing, relay. |
| **[HTTP Pull-Push](http-pull-push)** | **Polls** remote HTTP endpoints on a schedule and pushes each result to the subscribed channels — for sources that cannot push to you. | Per connection: url, interval, auth, timeout. |
| **[Trivy](trivy)** | Watches the **Trivy Operator** CRDs and streams vulnerability / config-audit / secret findings. Installs, upgrades and removes the operator. | Backs the **[Trivy](../plugins/trivy)** channel. |
| **[Sample](sample)** | Reference implementation for **provider developers**. | Starting point for custom providers. |

*(Each provider's exhaustive configuration lives in the reference [Provider reference](/0.6.31/providers/reference/index).)*

## Managing & configuring providers

Open **☰ → Manage extensions → Providers**. Each installed provider is a **card** showing its name, version and description, with a **⚙️ gear** (configure) and a **🗑️ delete** action:

![Manage providers](../../../_media/guide/manage-providers.png)

The **Card / List** toggle switches to one row per extension — the same information, easier to scan once you have a few installed. Both views tell you **where each extension comes from**: the icon and chip on every row name the marketplace serving it, which matters because a private marketplace can publish its own extension under an id that also exists in the public one.

![Manage providers, list view](../../../_media/guide/manage-providers-list.png)


Providers that connect to something external expose their settings behind the **gear**. For example, the **Syslog** provider lets you set the **listen Port**, the **Protocol** (UDP / TCP / both), **TCP framing**, queue/parallelism limits and optional **relay targets**:

![Syslog provider configuration](../../../_media/guide/provider-config-syslog.png)

Install a new provider from the **Install provider** field at the bottom (paste a package URL or **Browse**).

> **Some providers need the core restarted after installing**, and kwirth prompts you when they do. It applies to providers that own an HTTP route — their own ingestion endpoint, or their own configuration dialog — and to providers that listen on a port, because the core wires routes and opens listeners **while it starts up**. Installed without the restart, such a provider answers `HTTP 404` in its own dialog, or silently never opens its port. Nothing is broken and nothing needs reinstalling. Details in [When a restart is needed](../../admin/08-extending-kwirth#when-a-restart-is-needed).

## Admin guide

- **Install / enable / remove:** all providers are managed from **☰ → Manage extensions → Providers**, using the common flow described in [Extending kwirth](../../admin/08-extending-kwirth).
- **Configuration:** providers that talk to external systems (**Syslog**, **Kafka**, **OpenTelemetry**) expose their connection settings behind the card's **gear**; **Events**, **Metrics** and **Business** need no configuration at all.
- **Security:** a provider can bring **external, untrusted data** into kwirth — treat provider endpoints (Business `POST`, OTLP, Syslog) like any ingress and protect them accordingly.

## Notes

- Providers have **no channel tab of their own** — you configure them from the **provider manager** and see their data **through the channels** that subscribe to them.
- The **Trivy** provider is what makes the Trivy channel work; installing the channel pulls in the data path via this provider.

---

← Back to [Extension manuals](../index)
