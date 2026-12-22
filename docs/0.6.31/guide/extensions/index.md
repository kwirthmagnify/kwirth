# Part III — Extension manuals

This part is a **reference for every extension**, grouped by type. Each entry explains **what it is**, **how to use it** and **how to configure it**, with screenshots.

> All extensions are installed and managed the same way, from **☰ → Manage extensions → *(family)***. If you haven't seen the manager yet, read [Extending kwirth](../admin/08-extending-kwirth) first — it explains the common install / configure / enable / remove flow that every family shares.

> Some configuration fields — scripts, templates — can be **drafted by an LLM** from a description in plain words. See [Generate a field with AI](ai-assist).

## Plugins (channels)

The channels users work with. All are **plugins** you can install, update or remove, **Magnify** included: it stopped being part of the core, and the `-full` image and the desktop app bring it installed.

- 📄 [Log](plugins/log) — real-time log streaming.
- 📊 [Metrics](plugins/metrics) — live CPU/memory/network/IO metrics.
- ⚠️ [Alert](plugins/alert) — alerts on matching log lines.
- 🖥️ [Ops](plugins/ops) — day-to-day operations (shell, restart, inspect).
- 📁 [Fileman](plugins/fileman) — browse container filesystems and volumes.
- 🛡️ [Trivy](plugins/trivy) — vulnerability scanning.
- 🔍 [Magnify](plugins/magnify) — full cluster management (Lens/K9s-style).
- 🪟 [Remote](plugins/remote) — the whole of another kwirth in a tab of yours.
- 🔀 [Traces](plugins/traces) — live OpenTelemetry traces, with their span waterfall.
- 🌳 [Topology](plugins/topology) — interactive 3D cluster topology.
- ✨ [Pinocchio](plugins/pinocchio) — AI/LLM analysis of Kubernetes events.
- 🔎 [Censor](plugins/censor) — LLM-assisted log noise filtering.
- 💬 [mIRC](plugins/mirc) — cross-cluster direct messaging between users.
- 📰 [News](plugins/news) — RSS news feed reader (demo).
- 🧪 [Echo](plugins/echo) — reference/demo channel for plugin authors.
- 🩺 [Status](plugins/status) — the state of Kwirth itself.
- 🧩 [Provider Debug](plugins/provider-debug) — inspect the raw events a running provider emits.
- 🧩 [Sender Debug](plugins/sender-debug) — send a message by hand through a sender and read what it answered.

## [Providers (data sources)](providers/index)

Feed data into channels. Built-in: **Events**. Installable: **[Metrics](providers/metrics)**, **[Business](providers/business)**, **Tick**, **Validating**, **Kafka**, **OpenTelemetry**, **Syslog**, **HTTP Pull-Push**, **Trivy**, **Sample**. → **[Providers manual](providers/index)**

## [Senders (output destinations)](senders/index)

Deliver output to external systems. Delivery: **console**, **file**, **email-smtp**, **email-resend**, **teams**. Pipeline: **tee**, **regex**, **timed**, **ratelimit**, **composite**. → **[Senders manual](senders/index)**

## [Themes (appearance)](themes/index)

Restyle the whole UI. Bundled: **Avicii**, **SFY**, **Plexus**, **Post-Punk**, **Matrix**, **Depeche Mode**. → **[Themes manual](themes/index)**

## [Identity Providers (SSO connectors)](idps/index)

Sign in with an external identity: **Google** (OIDC), **Microsoft personal accounts** (OIDC), **GitLab** (cloud / self-managed, OIDC), **GitHub** (cloud / Enterprise Server, OAuth2). → **[IdP connectors manual](idps/index)** · see also [IdP integration](../admin/07-idp-integration).

## [Homepages (landing dashboards)](homepages/index)

Swap the home landing dashboard. Bundled: **Clusterized**, **Avicii**, **Matrix**, **Depeche Mode**. → **[Homepages manual](homepages/index)**

## [Login extensions (custom login pages)](logins/index)

Replace the standard login dialog with a **custom-branded login page** tied to a specific channel. Install from `/?loginExt=<id>`. Includes per-login channel access enforcement. → **[Login extensions manual](logins/index)**

## [Webhooks (inbound HTTP)](webhooks/index)

Inbound HTTP endpoints — the counterpart of senders. An external system posts an event to kwirth and a channel consumes it. → **[Webhooks manual](webhooks/index)**

## [Documentation packages](docs/index)

Self-contained docsify sites served directly by kwirth. The `core/kwirth` package (this guide) ships bundled. Additional packages can be installed from a URL, a local file or the registry. → **[Documentation packages manual](docs/index)**

## [AI toolsets (tools for the LLM)](aitoolsets/index)

Packaged groups of **tools** an LLM can call from an AI-enabled channel. Bundled: **K8s Inventory** (what there is), **K8s Describe** (what is wrong with one object), **K8s Observability** (events and logs), **K8s Metrics** (how much it consumes), **K8s Config & Secrets** (the configuration it really uses), **K8s Ops** (the writes), **Source Repos** (the code behind a crash) and **Playground** (toy tools). Installing one makes it **available**, an admin **grants** it to the plugins that may use it, and each channel then picks from what it was granted. A channel with nothing granted has **no** tools at all. → **[AI toolsets manual](aitoolsets/index)**

## [DCEs (dynamic core extensions)](dces/index)

Shared **objects** kwirth instantiates **once** and other extensions consume by id: code common to several extensions that does not belong in the core — a suite's icon set, a client, a cache. A consumer declares `{ "extensionType": "dce", "id": "<id>", "minVersion": "<version>" }` in its `requiresExtension`; kwirth refuses to install it without the DCE, and refuses to remove a DCE somebody requires. Available, among others: **[PDF](dces/pdf)**, **[Three.js](dces/three)** and **[Swagger UI](dces/swagger-ui)**, libraries shared by the extensions that need them, and **[Sample](dces/sample)**, a shared counter to see the machinery work. → **[DCEs manual](dces/index)**

## [Routers (reach a cluster with no direct path)](routers/index)

Carry Kwirth's traffic to a cluster you **cannot reach directly** — behind NAT, a firewall or a DMZ. A cluster-list entry keeps the cluster's real URL plus a **route** (a router and the cluster's uid); everything Kwirth does with it goes through the router on **your own** Kwirth, which authenticates it first. Back end only, configured in the **Routers** manager, installed and removed **without a restart**. Available: **[Bridge](routers/bridge)**, two Kwirths that reach each other through one outbound link. → **[Routers manual](routers/index)**

## [Packs (extension bundles)](packs/index)

A single `.tgz` that bundles multiple extensions of any type. Install one pack, get all its members at once. Members installed via a pack cannot be uninstalled individually — uninstall the pack to remove them all. → **[Packs manual](packs/index)**

---

> **Paid extensions** (e.g. Excubitor, Montag and pro IdP connectors) are not covered here; they will be documented in a separate **marketplace** section.
