# 🔍 Magnify (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-magnify`<br>
> **Icon:** 🔍

## Overview

**Magnify** is not just a channel — it's a **complete Kubernetes management tool** built *inside* kwirth, in the spirit of **Lens / K9s / Headlamp**. Where other channels stream one kind of data, Magnify streams **everything happening in your cluster** — all **Kubernetes artifacts** and all **events** — in real time, and lets you **act** on them.

On top of that live stream it adds:

- An **upward command stream** to send changes back to Kubernetes (create / edit / delete / restart / evict…).
- The ability to **open other kwirth channels from within Magnify** — Logs, Metrics, Trivy, Fileman, and shells (Ops) — as **windows**.
- **Editors** for Kubernetes objects, **full-text search** across artifacts, **cluster validation**, and **CRD** management.
- **LogSearch** — full-text search across pod logs without opening individual log streams.
- **Multi-cluster**: manage all your clusters from one place.

> Magnify is the closest thing to "a whole cluster IDE" inside kwirth, which is why it's the crown jewel. It used to be built into the core; since `plugin/magnify@0.1.0` it is a **plugin**, installed and updated like any other.

## When to use it

- As your **primary cluster console** — browse, inspect, edit and operate every kind of object.
- To **jump between tools** on one object (see its logs, then its metrics, then shell in) without leaving the page.
- To **search logs across many pods** at once, validate the cluster, or manage CRDs.

## Starting Magnify

It needs **no configuration**. Put **any** resource in the selector (it doesn't matter which), set **Channel = `magnify`**, **ADD**, then **gear ⚙ → Start**. The cluster overview appears and fills in within milliseconds.

**To give it the whole screen**, press **Full screen**, at the top right of its bar (since `0.3.6`): kwirth's own bars go away, and Magnify's full-screen bar has the way back. It is the same as the tab menu's *Full screen*. The button is not in the desktop app, where Magnify already fills the window.

## Permissions

Magnify declares three scopes, each granting everything below it. They are set per user or API key in [Security & permissions](../../admin/04-security-and-permissions).

| Scope | Grants |
|---|---|
| `magnify$user` | **Open** Magnify and see the cluster's **health**: its metrics and its event feed. It does **not** list resources. |
| `magnify$read` | Also see the **workloads and configuration** — pods, deployments, services, config maps… — with their contents. |
| `magnify$write` | Also **change** those: apply, delete, evict, scale, restart, trigger a CronJob. |

`cluster` and `admin` sit above all three, so an administrator is unaffected.

🔴 **The infrastructure is not in any of them.** Nodes, CustomResourceDefinitions, PersistentVolumes, ClusterRoles, StorageClasses, IngressClasses, the Namespace list and the whole [Gateway API](#gateway-api) belong to the **installation**, not to a slice of it, so seeing them — *or touching them* — asks for **`cluster`**.

That is the line between a developer and an administrator: `read` and `write` are for what a developer works with. A developer with `magnify$write` can delete a pod and **cannot drain a node**, cordon it, open a shell on it or delete an image from it.

> ⚠️ **Before `plugin/magnify@0.2.0` Magnify checked nothing.** Any key that could reach the channel opened it and saw the whole cluster. If you upgrade and somebody loses access, that is why: give them `magnify$user` or above.

### Limiting what is seen

Two limits apply on top of the scopes, and both are enforced by Magnify itself:

- **Namespaces.** The `Namespaces` field of the resource limits Magnify to them: a key limited to `pre` sees the pods, deployments and config maps of `pre`, and nothing of `pro`. It does not affect the infrastructure, which is behind `cluster` either way.
- **Hidden kinds.** `magnify$read` can be narrowed from the **gear ⚙** next to it in the scope selector: tick the kinds to hide — typically **ConfigMap** and **Secret**, the two that carry credentials — and that key stops seeing them, in the listings and in the live event feed alike.

> ⚠️ Hiding **fails open** for anything new: a kind nobody ticked is visible, so a CRD added later shows up until somebody hides it.

### What the Preferences panel offers

The panel's sections follow the same scopes, and are shown disabled with the reason rather than hidden: **Display** always, **External content**, **Data management** and **Debug** with `magnify$read`, **Custom actions** with `magnify$write` (they run pods and shells), and **Extensions** with `admin` — it opens the core's extension managers, which are not Magnify's to grant.

## The cluster overview

The landing screen (a header with **cluster name, Kubernetes version, platform and node count**) has **three sections**:

![Magnify cluster overview](../../../_media/guide/channel-magnify-overview.png)

**1 · Consumption charts.** Real-time cluster consumption — **% CPU**, **% Memory** and network **Tx / Rx Mbps** — drawn live (no Prometheus needed). They come from the **[Metrics provider](../providers/metrics)**; if it is not installed, this section says so instead of drawing empty charts.

**2 · Validations.** The row of hexagon **badges**, one per resource kind (node, ConfigMap, Secret, Deployment, ReplicaSet, StatefulSet, DaemonSet, Job, Ingress, Service, volume, Role, ClusterRole…). Each badge carries **two counters — errors and warnings** — from Magnify's cluster validation, so you can spot at a glance which kinds of objects have problems (e.g. a red count on *Deployments* tells you a workload needs attention).

**3 · Recent cluster events.** A live feed of the latest Kubernetes **events** (container created/started, image pulled, job completed, pod created…), each timestamped, with **MORE EVENTS** to open the full stream. They come from the **[Events provider](../providers/events)**; if it is not installed, this section says so instead of an empty list. An empty list with the provider installed is a quiet cluster: Kubernetes keeps its events for about an hour.

## The navigation pane

The left pane groups everything the cluster contains. Click a category to expand it:

![Magnify navigation pane](../../../_media/guide/channel-magnify-nav.png)

| Category | Contains |
|---|---|
| **Overview** | The cluster dashboard above. |
| **Cluster** | Nodes, namespaces and cluster-scoped info. |
| **Workload** | Pods, Deployments, Daemon Sets, Replica Sets, Replication Controllers, Stateful Sets, Jobs, Cron jobs. |
| **Config** | ConfigMaps, Secrets and other configuration objects. |
| **Network** | Services, Ingresses, the [Gateway API](#gateway-api) and other networking objects. |
| **Storage** | Volumes, claims, CSI drivers, volume attachments. |
| **Access** | RBAC — Roles, ClusterRoles, bindings, service accounts. |
| **Custom** | Your **CRDs** and their instances. |
| **Preferences** | Magnify's own settings (see below). |

## Browsing resources

Each list is a rich, live table. For example, **Workload → Pods**:

![Magnify pods list](../../../_media/guide/channel-magnify-workload.png)

- Columns include **Name, Namespace, Container, live CPU, live Memory, Restarts, Controller, Node, Age, Status**.
- **Filter** by column (Node / Namespace / Controller) or free-text **Search**.
- Create objects directly (**+ New pod**, etc.).
- Everything updates in real time as the cluster changes.

## View options

The **last icon** in the Magnify window's top bar (the ☰ **list** icon, top-right) opens a **View options** menu that controls how the current artifact list/overview is rendered:

![Magnify view options menu](../../../_media/guide/channel-magnify-viewoptions.png)

| Option | What it does |
|---|---|
| **Grid** | Show artifacts as a **grid of cards** (icon tiles). |
| **List** | Show artifacts as a **dense list/table** (the default). |
| **Status bar** | Toggle the bottom **status bar** (counts / selection summary). |
| **Check box** | Show a **selection checkbox** on each row, for multi-select. |
| **Folder tree** | Toggle the left **folder tree** navigation pane. |
| **Select all** | Select **every** artifact currently listed. |
| **Select none** | Clear the current selection. |
| **Invert selection** | Select the unselected and vice-versa. |

Ticks (✓) mark the currently-active view toggles. **Grid/List** are mutually exclusive; **Status bar / Check box / Folder tree** are independent on/off toggles; the three **Select** actions operate on the current list.

## Acting on objects

Select an object (or several) and an **action toolbar** appears — this is where Magnify **integrates the other channels**:

![Magnify action toolbar](../../../_media/guide/channel-magnify-actions.png)

| Action | What it does |
|---|---|
| **Pod details** | Full details of the object. |
| **Shell** | Open a shell into a container (the [Ops](ops) channel). |
| **Edit** | Edit the object's manifest in an editor and apply. |
| **Logs** | Open a [Log](log) window for the object. |
| **Metrics** | Open a [Metrics](metrics) window. |
| **Fileman** | Browse the container filesystem ([Fileman](fileman)). |
| **Trivy** | Scan it for vulnerabilities ([Trivy](trivy)) — Magnify can even deploy the Trivy Operator if it isn't installed. |
| **Delete / Evict** | Remove or evict the object. |

## Object details & editing

**Pod details** (and the equivalent for every other kind) opens a **detail window** with the object's **Properties** (created, namespace, labels, annotations, owner, status, node, IPs, service account, QoS…) and, for pods, its **Conditions** — plus the same per-object toolbar (copy, edit, logs, metrics, fileman, trivy, topology, delete, evict):

![Magnify pod details window](../../../_media/guide/channel-magnify-pod-detail.png)

- Cross-references are **links** — click the namespace, owner controller, node or service account to jump to that object.
- The same pattern gives every kind its own detail window: **Secret** details, **Node** details (and a **shell into a node**), **image** details, and so on.

**Editing manifests.** The **✏️ Edit** action opens the object's **manifest in a YAML editor**; change it and **OK/Apply** to push it to Kubernetes. For example, editing the `coredns` ConfigMap:

![Magnify — edit a ConfigMap manifest](../../../_media/guide/channel-magnify-configmap-edit.png)

**Secrets** get a detail view that lists their **Data** keys (values shown behind a lock; here masked for the docs):

![Magnify — Secret details](../../../_media/guide/channel-magnify-secret-detail.png)

## Nodes, node shells & images

**Cluster → Nodes** lists your nodes with live **CPU / Memory** usage, **taints**, **roles** and Kubernetes **version**. Select a node and you can open a **shell on the node itself** — Magnify launches a small helper pod to bridge you in:

![Launching a node shell](../../../_media/guide/channel-magnify-node-shell-start.png)

Once it's up you get a full TTY **on the node**, where you can inspect node-level processes — the k3s/kubelet agent, containerd, the CNI, ingress, etc.:

![Node shell running](../../../_media/guide/channel-magnify-node-shell.png)

**Cluster → Images** inventories every container **image** across the cluster (name, tag, size). Each image's detail shows its **registry**, **tag**, **digest (SHA)**, full reference names, and the **nodes that have it pulled**:

![Image details](../../../_media/guide/channel-magnify-image-detail.png)

## The windowed system

Magnify is a **windowed** tool. Each action opens a **floating window** you manage like a desktop app — **move, resize, minimize, maximize, pin, close** — with a **taskbar** at the bottom. So you can watch a pod's **Logs** in one window while its **Metrics** update in another, side by side:

![Magnify floating log window](../../../_media/guide/channel-magnify-windows.png)

## Searching: artifacts vs. logs

Magnify has **two different full-text searches**, both launched from the **Cluster → Overview** toolbar (the same toolbar that hosts *Kube works* and *Topology*). They look alike but search very different things — it's worth knowing which one you want:

- **🔎 Search** — searches across **every Kubernetes artifact** in scope: the objects themselves (their manifests — names, labels, annotations, spec fields, …). Answers *"which **objects** mention X?"*.
- **🔎 Log search** — searches across the **logs of all pods** in scope (their logstreams), without opening a Log window per pod. Answers *"which **pods logged** X?"*.

### Log search

**Log search** fans a query across the logs of **many pods/containers at once** and returns results **grouped by container** — then click a hit to open that container's [Log](log) window:

![Magnify log search panel](../../../_media/guide/channel-magnify-logsearch.png)

| Option | Default | Notes |
|---|---|---|
| **Search term** | — | Plain text or JavaScript regex. |
| **Lines per container** | **100** | Maximum **500** (the cap keeps memory/latency sane). |
| **Scope** | all containers in view | Narrow to namespace / group / pod / container. |

- A **Stop** button (red) cancels an in-flight search immediately, on both frontend and backend.
- Searches are **concurrent** — each gets a unique id, so multiple log-search panels run and stop independently. Closing a panel auto-stops its search.

### Search (artifacts)

**Search** runs over the **artifacts** (Kubernetes object definitions) in scope — opened from the **Cluster → Overview** toolbar it covers the **whole cluster** (the window title reads *"Search — All cluster"*). Type at least **3 characters** and it lists every matching object, showing for each hit **which field matched** (a `metadata.labels…`, `annotations…`, spec path, …) and a running **Results** count; click a result to jump straight to that object's detail:

![Magnify artifact search](../../../_media/guide/channel-magnify-search.png)

Refine the query with:

| Option | What it does |
|---|---|
| **Include status** | Also search each object's **live status**, not just its spec/manifest. |
| **Match case** | Make the search **case-sensitive**. |
| **Merge repeated results** | Collapse multiple field-hits on the **same object** into one entry. |

Use it to find, say, every object carrying a given label or referencing a given ConfigMap.

## Kube works — custom actions

The **Cluster → Overview** toolbar has a **Kube works** menu (the 🧰 toolbox at the top-left of the Magnify window). It lists your **custom actions** — one-click operations you define once and reuse:

![Magnify Kube works menu](../../../_media/guide/channel-magnify-kubeworks.png)

A **custom action** launches a **utility/debug pod from a YAML manifest** you provide, optionally doing something **when it's ready** (e.g. dropping you into a shell). Typical examples: an `Ubuntu` or `Alpine` debug box, a `DNS Utils` pod to test cluster DNS, or purpose-built `network-sec` / `siem` / `OTel` helpers. Think of it as a personal library of `kubectl debug`-style shortcuts, right in the overview.

*(A companion **kwirth works** menu appears when you define **kwirth-type** custom actions.)*

You create and manage these under **Preferences → Custom actions** (below).

## User Preferences

Magnify has its **own Preferences** panel (left nav **Preferences**). It's an accordion; expanded, every section:

![Magnify preferences — all sections](../../../_media/guide/channel-magnify-preferences.png)

| Section | What it holds |
|---|---|
| **Display** | **Palette mode** (light/dark) and an **About** shortcut. |
| **Custom actions** | Your library of one-click **[Kube works](#kube-works--custom-actions)** operations. Each has a **Type** (**Kube**), a **Name** (what shows in the menu), a **pod YAML** (the manifest to launch) and an **on-ready** behaviour (what to do once the pod is up — e.g. *nothing*, or open a shell). **Add** / **Remove** them here; they then appear in the **Kube works** menu on the Cluster Overview. |
| **External content** | **Max messages** kept for embedded external content. |
| **Data management** | Choose **what Magnify streams and keeps**: toggles **Keep Helm data** and **Keep managed fields**, plus a per-**resource-kind** checklist (Node, Namespace, Pod, Deployment, DaemonSet, ReplicaSet, StatefulSet, Job, CronJob, ConfigMap, Secret, Service, Ingress, PV/PVC, Roles & bindings, metrics, Endpoints, PriorityClass, RuntimeClass, VolumeAttachment, CRDs & instances, CSI objects, ServiceAccount, webhooks, Lease…). Untick a kind to stop streaming it — useful to cut noise/load on big clusters. |
| **Debug** | Inspect the client: **Files collection** (object cache size), **Metrics names**, **Channel object**, and **Message tracing** (log received messages to console), with **RELOAD** / **SHOW**. |
| **Extensions** | A **MANAGE** shortcut that opens the **Plugins / Providers / Senders** managers — so you can manage extensions **without leaving Magnify**. They are your own kwirth's: on a tab of another cluster the buttons are disabled, and that cluster's extensions are managed with the [Remote](remote) channel. |

### Two versions in About

**Preferences → Display → About** can show two versions (since `0.3.9`):

| Line | What it is |
|---|---|
| **VERSION** | the kwirth **application** you are using: the web page you opened, or the desktop app |
| **CONNECTED KWIRTH** | the kwirth of the **cluster** you are connected to. It is there only when it is another version |

![About with the application's version and the connected kwirth's](../../../_media/guide/channel-magnify-about.png)

They differ when you reach a cluster through **its own** kwirth: a desktop just upgraded, connected to a kwirth inside the cluster that is still on an older version, shows both. Before, only the connected one was shown, as if the upgrade had not worked.

> **The plugins come from the kwirth you are connected to**, Magnify included. If About shows a single version and you expected two, that kwirth has a Magnify older than `0.3.9`: update it there. A kwirth application older than this field also shows one, the connected kwirth's.

## Gateway API

Since **`plugin/magnify@0.4.0`** the [Gateway API](https://gateway-api.sigs.k8s.io/) (`gateway.networking.k8s.io`) is part of **Network**, next to Ingresses, and not a group of unknown CRDs under **Custom**. Its **standard** kinds each have their own folder:

| Folder | Kind | Columns |
|---|---|---|
| **Gateways** | `Gateway` | Gateway class, addresses, listeners, Programmed |
| **Gateway classes** | `GatewayClass` | Controller, Accepted |
| **Listener sets** | `ListenerSet` | Parent Gateway, listeners, Programmed |
| **HTTP routes** · **gRPC routes** · **TLS routes** | `HTTPRoute`, `GRPCRoute`, `TLSRoute` | Hostnames, parents, Accepted |
| **TCP routes** · **UDP routes** | `TCPRoute`, `UDPRoute` | Parents, Accepted |
| **Reference grants** | `ReferenceGrant` | From, To |
| **Backend TLS policies** | `BackendTLSPolicy` | Targets, hostname |

The **experimental** kinds of the group (those of its *experimental* channel only) are not there: they stay under **Custom** like any other CRD.

**The folders are always there.** A folder whose CRD the cluster does not have says **"… is not installed in this cluster"** instead of showing an empty list, so *there are none* and *there is no Gateway API* never look the same. If Magnify could not read the CRD list it says it **cannot tell**. Installing the CRDs turns the folders into lists live, without reloading.

**Kwirth itself must be allowed to read it.** Magnify lists with Kwirth's own service account, so its ClusterRole needs the API group `gateway.networking.k8s.io`: the manifests and the Helm chart of Kwirth include it since chart `0.4.1` (see [the API groups kwirth needs](../../admin/01-deployment#the-api-groups-kwirth-needs)). An older installation does not; there, since **`plugin/magnify@0.4.1`**, a folder whose CRD is installed but cannot be listed says **"Kwirth's service account cannot list it"** instead of showing an empty list, and the overview says *no permission*. The same refusal for any other CRD (those under **Custom**) is one warning per CRD in Kwirth's log.

**Accepted** on a route sums up what its parents said: `True`, `False`, or `Pending` while no Gateway has answered — which is what you see when no controller implements the Gateway class. **Network → Overview** counts every kind (or says *not installed*, or *no permission*).

**Details** show each object's conditions and its relations as links: a route's **Parents** and **Rules** (what each rule matches and the backends it sends to, with their weights when traffic is split), a Gateway's listeners with their status and the **routes and listener sets attached to it**, a class's Gateways, a ReferenceGrant's *From* and *To*, a policy's targets and CA certificates. **Create** opens the editor with a template of the kind.

🔴 **The Gateway API asks for `cluster`.** It is the cluster's network entry — the Gateways, the classes, and the routes that decide where traffic goes — so seeing or touching any of it, in any namespace, asks for `cluster`, not for `magnify$read` or `magnify$write`.

## Editors, validation, search & CRDs

- **Editors** — open any object's manifest, edit, and apply changes online. Searching inside the editor (`Ctrl`/`Cmd`+`F`) scrolls to each match.
- **Cluster validation** — Magnify surfaces inconsistencies/errors/warnings detected across your artifacts (a validation ribbon on the overview).
- **Full-text search** — search across all Kubernetes artifacts, not just logs.
- **CRDs** — browse and manage your Custom Resource Definitions and their instances under **Custom**.

## Desktop (kwirth Magnify)

The **desktop** app is built for local work like Lens/K9s/Headlamp: instead of connecting to one cluster, it lists **all contexts in your local `kubeconfig`** (refreshing availability automatically) and lets you add **remote** clusters (Docker/External/Kubernetes kwirth servers). See [Deployment → Desktop](../../admin/01-deployment).

## Admin guide

- **Install / update / remove:** **☰ → Manage extensions → Plugins** → **Magnify**, like any other plugin. It already comes installed in the `-full` image (the plain image tag and `latest`) and in the desktop.
- **Metrics:** the consumption charts and the Metrics windows need the **[Metrics provider](../providers/metrics)** (and the windows, the [Metrics](metrics) plugin). Both come in the `-readonly` / `-full` images and the desktop.
- **Events:** the recent cluster events, and the events of an object in its details, need the **[Events provider](../providers/events)**. It comes in the `-readonly` / `-full` images and the desktop.
- **Permissions:** because Magnify can do *everything*, it honours the full scope model — browsing needs read/streaming scopes; restarting/deleting needs `ops$restart`, and cluster-level mutations need `cluster` on the target objects. Grant Magnify power deliberately (see [Security & permissions](../../admin/04-security-and-permissions)).
- **Trivy Operator:** Magnify can deploy the Trivy Operator to a cluster that doesn't have it, enabling vulnerability scans.

## Notes

- Magnify streams **live** — lists and metrics reflect the cluster as it changes, no refresh needed.
- It's a superset console: most things you'd do across several channels, you can do from Magnify's windows.

---

← Back to [Plugins (channels)](index)
