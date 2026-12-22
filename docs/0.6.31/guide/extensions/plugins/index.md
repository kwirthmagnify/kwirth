# Plugins (channels)

**Channels** are the features users open in the [resource selector](../../user/04-selecting-resources) to observe and operate their clusters — Log, Metrics, Alert, Ops and so on. Every channel is a **plugin** you install, update or remove. Some already come installed: which ones depends on the [image](../../admin/01-deployment#the-image-what-comes-inside) you run.

## Managing channel plugins

Install, update and remove channel plugins from **☰ → Manage extensions → Plugins**:

![Plugins manager](../../../_media/guide/admin-plugins-manage.png)

The **Card / List** toggle switches to one row per extension — the same information, easier to scan once you have a few installed. Both views tell you **where each extension comes from**: the icon and chip on every row name the marketplace serving it, which matters because a private marketplace can publish its own extension under an id that also exists in the public one.

![Plugins manager, list view](../../../_media/guide/admin-plugins-manage-list.png)


Each card shows the plugin's **name**, **version**, a short **description** and its **source** (an npm/registry URL, or a **`dev`** badge for a local build). Use the per-card icons to open its website, open its **⚙ Settings** (a JSON **installation-config** editor for that plugin) or **delete** it, the **Card / List** toggle and **Filter** to browse, and **Install plugin** (URL or **BROWSE…**) to add one. Installing a plugin makes its channel appear in the resource selector; removing it hides it. See [Extending kwirth](../../admin/08-extending-kwirth) for the full manager reference.

## The channels

| Channel | What it does | Packaging |
|---|---|---|
| 📄 [Log](log) | Real-time log streaming | plugin |
| 📊 [Metrics](metrics) | Live CPU / memory / network / I/O metrics | plugin |
| ⚠️ [Alert](alert) | Alerts on matching log lines | plugin |
| 🖥️ [Ops](ops) | Operations: shell, restart, inspect | plugin |
| 📁 [Fileman](fileman) | Browse container filesystems and volumes | plugin |
| 🛡️ [Trivy](trivy) | Vulnerability scanning | plugin |
| 🔍 [Magnify](magnify) | Full cluster management (Lens/K9s-style) | plugin |
| 🩺 [Status](status) | What this kwirth has inside and how it is doing: extensions, routes, databases, its own log | plugin |
| 🪟 [Remote](remote) | The whole of another kwirth in a tab: its menu, its managers and its channels | plugin |
| 🔀 [Traces](traces) | Live OpenTelemetry traces: the list, the span waterfall and the span detail | plugin |
| 🌳 [Topology](topology) | Interactive 3D cluster topology | plugin |
| ✨ [Pinocchio](pinocchio) | AI/LLM analysis of Kubernetes events | plugin |
| 🔎 [Censor](censor) | LLM-assisted log noise filtering | plugin |
| 💬 [mIRC](mirc) | Cross-cluster direct messaging between users | plugin |
| 📰 [News](news) | RSS news feed reader (demo) | plugin |
| 🧪 [Echo](echo) | Reference/demo channel for plugin authors | plugin |
| 🧩 [Provider Debug](provider-debug) | Watch the raw events a provider emits | plugin |
| 🧩 [Sender Debug](sender-debug) | Send a message by hand through a sender and read its answer | plugin |
| 🧩 [Net Tools](nettools) | Resolve DNS names and check TCP ports from where kwirth runs | plugin |

### Autonomous channels

Most channels **observe cluster resources**, so opening one asks you to pick a cluster, namespace, pod or container. A few channels are **autonomous**: they need nothing from the cluster and open directly, without asking for a scope. Autonomous channels exist to bring **standalone applications** — games, dashboards, small tools, embedded widgets — into kwirth while reusing its sign-in, permissions and persistence. See [Autonomous plugins](/0.6.31/plugins/autonomous) for how they are built.

> All channels share the same [lifecycle](../../user/05-channels): select resources → **ADD** → gear **▶ Start** → configure → read. Follow the links above for each channel's specific configuration and usage.
