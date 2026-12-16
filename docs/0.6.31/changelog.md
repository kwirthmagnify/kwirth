# Change log
Although not too exhaustive, this page contains some detail on what has been done on each version.

## 0.6.31
Minor but powerful features:

  - **Microsoft personal account** (`@kwirthmagnify/kwirth-idp-microsoft-personal`): a new identity provider connector to sign in with an outlook.com, hotmail.com or live.com account, for organizations with neither Microsoft 365 nor a Microsoft directory. Work and school accounts are not accepted. See [its manual](guide/extensions/idps/microsoft-personal).
  - **AI toolsets that work through a provider.** A toolset can declare `ECapability.PROVIDERS` and name the providers it uses (`providers: ['aws']`); its tools then get **only those** providers' handles — their reads (`getData`) and, new, their **operations**: `IProvider.getOperations()` lists them and `runOperation(name, args, { dryRun })` runs one, and the core **logs every run** with the channel it ran for, the dry run and the outcome. The credential stays in the provider: the toolset holds none. `kwirth-common-back` (0.6.11) brings `IProviderOperationInfo`, `IProviderOperationOptions` and `IProviderOperationResult`; `kwirth-common-ai` (0.5.80) `ECapability.PROVIDERS`, `IProvidersCapability` and the consumer in `IToolContext`. The scaffold takes `--providers` (`tools/create-kwirth-aitoolset.mjs`).
  - **Login access**: a new tab in **Kwirth settings** restricts where kwirth can be logged into from — a list of IPs and CIDRs, IPv4 or IPv6, checked on the password login, the password change, the identity provider sign-in and the access requests. **Off on a new installation**; it cannot be saved switched on with an empty list, nor with a list that leaves out whoever saves it (the import of a configuration bundle checks the same). It is read on every attempt, so switching it off in the `kwirth.settings` ConfigMap works without a restart. The tab shows how kwirth sees you, with **Trust my proxy** and **Add localhost** to fill the lists. Refused logins say *"Login is not allowed from your IP address."* `kwirth-common` (0.5.82) brings `ILoginIpFilter`, `ELoginRefusal`, `ICallerAddress` and `ESsoResult.IPNOTALLOWED`.
  - **A comment on every Login access entry.** Each allowed address and trusted proxy carries a free-text comment (*Office network*, *Ingress controller pods*…) that is only for whoever reads the list; kwirth checks the address alone. **Add localhost** and **Trust my proxy** fill one in. The **Kwirth settings** dialog is larger, and its **General** tab explains each setting in a card: what it does, when a change applies and where the value comes from when it is not set there. `kwirth-common` (0.5.85) brings `ILoginIpEntry`; ⚠️ the lists change shape (`{ address, comment }` instead of plain strings), so a list saved before must be entered again. **Add my IP** puts the address kwirth sees you with on the allowed list in one click; it is enabled only when that address is really yours — a direct connection or one through a trusted proxy — never when it is the proxy's own. A Login access list saved before the comments existed is still read as it was (it used to stop every login, the admin's included, even with the filter switched off), and nothing stored in the wrong shape can make a login fail any more.
  - **The client address can no longer be forged.** `X-Forwarded-For` is believed only when the connection comes from a **trusted proxy** (configured in the same tab) and is read from the right, skipping trusted hops; before, kwirth took the header as it came. This also fixes the login's brute-force protection, which could be dodged by sending a different `X-Forwarded-For` on every attempt. ⚠️ Behind an ingress, configure the trusted proxies: without them everybody is seen with the ingress's address.
  - **Merging configuration files.** A new **Portability** tab in **Kwirth settings** merges several files exported with *Kwirth export* — and, if you want, this kwirth's current configuration — into a new one to download. The sources are shown in merge order, which you can change. What is in one source only, or identical in all of them, goes in on its own; only what **differs** is asked, naming the field that differs, and the file cannot be downloaded while anything is pending. A secret blanked by a credential-free export does not count as a difference: the value of the source that carries it is kept. Kwirth's own part is merged element by element (marketplaces, registries, addresses, log levels, AI providers and models, loose values); an extension is taken whole from one source. Nothing is applied: the result is imported with *Kwirth import*. `kwirth-common` (0.5.94) brings the merge (`analyzeMerge`, `buildMerged`, `EConfigMergeItemKind`) and moves `validateBundle` and `normalizeEntry` there from the back end. See [the guide](guide/admin/02-initial-config?id=merging-several-configuration-files).
  - **Clusters you sign in to.** An entry of the cluster list can now have **Credentials = Login** instead of a stored API key: when you use it, Kwirth asks for a user and password **of that cluster's own Kwirth** —any of its users, not necessarily the one you are logged in with here—, signs in there and keeps the key it hands out. The password is never stored. Credentials are separate from how the cluster is reached, so a cluster behind a router (Bridge, IRIA Ianus) can use Login too. The entry says **as &lt;user&gt;**, **login required** or **session expired** (the remote's key lasts 24 hours), and **Sign out** forgets the session. See [the guide](guide/admin/06-cluster-management?id=signing-in-to-a-cluster).
  - **Manage cluster list keeps what you save in place.** Saving left the entry highlighted with an empty form —and whatever was typed next overwrote it—, moved it to the end of the list, and entries sharing a URL could be drawn twice.
  - **Several Kwirths on one domain no longer overwrite each other in the browser.** The browser keeps one localStorage per domain, whatever the path, so Kwirths served from the same domain under different paths (`/kwirth-a`, `/kwirth-b`…) shared every key: the same user in two of them overwrote each other's recent and favourite tabs, workspaces, theme and homepage, and so did every extension that keeps something there. Now a Kwirth under a path keeps everything in **one entry named after its path**, with the same keys inside; the core and every extension use localStorage exactly as before. A Kwirth served at the root is not affected and keeps what it had. See [Several kwirths on one domain](installation?id=several-kwirths-on-one-domain).
  - **A tab in a window of its own.** *Pop out* (tab menu → Tab) moves a tab to a browser window of its own, with only the channel and a slim bar (tab, cluster, *Pop in*) — to put a cluster on a second monitor, or watch several clusters at once. It is the same tab, alive: nothing reconnects and nothing is lost. The plugin runs **in** that window, so no extension had to change. *Pop in*, *Bring it back* or closing the window returns it; a channel that runs other channels inside (Magnify) comes back restarted. Not in the desktop app. See [the guide](guide/user/05-channels?id=a-tab-in-a-window-of-its-own).
  - **Extensions load faster after the first login.** Each extension's `front.js` is asked for by its version and cached by the browser until the version changes, and it travels compressed. Extensions under development (`kwirth-dev.json`) are never cached.
  - **Kwirth import and export say what they did in a message box**, instead of a line at the bottom of the dialog that was out of sight.
  - **The cluster's id in the homepage**, under *Cluster Info*, with a button to copy it: it is the *Cluster UID* a routed cluster-list entry asks for.
  - **A marketplace manifest that cannot be read says why.** The log used to say only *fetch failed* —the same for a DNS failure, a refused connection, a certificate or a timeout— while the URL opened fine in a browser; it now adds the real cause, code and message (`(cause: ENOTFOUND — getaddrinfo ENOTFOUND …)`).
  - **Extension tags.** Every extension, of any type, says what it is **for** with a list of tags — `observability`, `log`, `kubernetes`, `ai`, `game`… — shown as chips on its card. The catalog of every manager gets a **tags filter**: ticking several shows what carries **all** of them. Tags come from a closed catalog (`EExtensionTag`, 55 of them), so the same idea is always spelled the same way; `kwirth-common` (0.5.95) brings it with `extensionTagsOf`, and `tags` in `IMarketplaceEntry` and (0.5.96) `IDceMeta`. Extensions declare `"tags"` in their `package.json`, the builds carry it to `dist/package.json`, and every scaffolder asks for them (`--tags a,b`, required with `--id`). See [the guide](guide/admin/08-extending-kwirth?id=the-manager-same-pattern-everywhere).
  - **User tags**: an admin labels each user with tags of the form `<extension>:<value>` (e.g. `agora:sre`) in **User security**, and each extension reads its own to adapt **how** it works for that user — an AI assistant answering an executive with an overview and an SRE with the detail. They grant **no** permission. Extensions get them in `IUserInfo.tags` through `getUsers()`; `kwirth-common` (0.5.80) brings `userTagsOf`, `normalizeUserTags` and `userTagsProblem`.
  - **Script sender** (`@kwirthmagnify/kwirth-sender-script`): a sender whose destination is a script written in its configuration — `sh`, `bash`, `pwsh`, `powershell` or `cmd` — getting the message on stdin (text or JSON) and/or as `KWIRTH_*` variables, in a clean environment that never inherits the back end's credentials, with a timeout that kills the whole process tree. A batch is one run. It can wait for the script and return its result, or return as soon as it starts (at most 20 runs in the background per configuration). See [script](guide/extensions/senders/script).
  - **Multi-line fields and an AI assistant in extension configuration.** Extension configuration forms gain a `textarea` field (monospaced, fixed height, kept verbatim), fields marked `secret` beyond `password` (masked, with the eye, and left out of credential-free exports), and `aiInstructions`: with an LLM configured in kwirth, a button drafts the field from a plain-words description. **The AI only writes the text** — it runs nothing, gets no secret, and what it writes is not saved until you save it. `kwirth-common` (0.5.86) brings the field properties and `IConfigAiAssistRequest`/`IConfigAiAssistResponse` for `POST /core/aiconfig/assist`. A new configuration now starts from the defaults its schema declares, and saving one closes the edit.
  - **Dynamic core extensions (DCE)**: a new extension type for **objects several extensions share** but that do not belong in the core — a suite's icon set, a client, a cache. Kwirth calls the DCE's factory once, keeps the instance, and any plugin, provider, sender, webhook, theme, homepage, IdP connector or AI toolset gets it with `getDce()`. A consumer declares `{ "extensionType": "dce", "id": "<id>", "minVersion": "<version>" }` in `requiresExtension` (the same shape as `requires` in the marketplace manifests): it is not installed without its DCE, a DCE in use cannot be removed, and a breaking (major) update is refused while somebody depends on the old one. DCEs load before every other family. Ships with the **Sample** DCE and a scaffold (`tools/create-kwirth-dce.mjs`).
  - **React Flow and ELK leave the core** for the **XYFlow** DCE: a kwirth that draws no diagrams no longer loads them (the core's bundle is ~200 KB lighter, and elk's lazy chunk is gone). The core now publishes `ReactDOM` in `window.__kwirth__`, so that a DCE bringing a React library renders through the same react-dom. The Status graph and the Iter map consume the DCE.
  - **Metrics and events leave the core.** The **Metrics** channel is now a plugin, and the **Metrics** and **Events** providers are installable extensions (`@kwirthmagnify/kwirth-provider-metrics`, `@kwirthmagnify/kwirth-provider-events`). Both come installed in the `-readonly` / `-full` images and the desktop, the plugins that live on them declare them as requirements, and Magnify says so in its overview when one is missing instead of drawing nothing. In a cluster the core no longer carries any provider of its own.
  - **Providers can be read, not only subscribed to**: `IProvider.getData(request)` (with `getDataHelp()` describing the request), asked through the provider handle. Magnify reads its events feed this way. `kwirth-common-back` also gains `createResourceWatcher`, the reconnecting Kubernetes watch the events provider uses.
  - **More of the core in the common packages**, ahead of Magnify becoming a plugin. `kwirth-common-back` (0.6.4) carries the cluster operations Magnify runs — scale, restart, cordon, drain, evict, a shell or a work pod on a node, cron jobs, the default IngressClass, purging an image from every node — and `kwirth-common-front` (0.5.66) the icon of every Kubernetes kind (`getIconFromKind`) and the safe way to draw a channel's icon or open another channel (`getChannelIconSafe`, `getChannelIconOf`, `createChannelInstance`). Any extension can use them, and at runtime they are the core's copy, so nothing is bundled twice.
  - **One configuration store for every extension.** Plugins, providers, routers, logins, identity providers, senders, webhooks and AI toolsets keep their configuration the same way: **one Kubernetes Secret per extension** (`kwirth-<type>-<id>-config`), all of it, not only the passwords. What is saved is **checked against what the extension declares**: while a required field is empty **Save** stays greyed out and says which, and anything else refused is marked in red on its field, with nothing stored. ⚠️ No migration: configuration saved by an older kwirth in the old ConfigMaps (and the shared `kwirth-idps`, `kwirth-sender-configs`, `kwirth-webhook-configs`) is not read; enter it again or bring it with *Kwirth import*. `kwirth-common` brings `IConfigValidationError`, `applyConfigDefaults`, `pruneConfig` and `validateConfig`. See [Extending kwirth](guide/admin/08-extending-kwirth?id=install-configure-remove).
  - **Uninstalling keeps the configuration unless you ask.** The uninstall confirmation of every family that keeps one carries **Also delete its configuration**, unticked: left so, reinstalling the extension later finds its configuration as it was — a webhook keeps its URLs, an AI toolset its settings **and its grants** (it used to lose the grants). The API takes `?deleteConfig=true`.
  - **Webhooks keep a base configuration.** The common fields a webhook declares are stored (they were lost) and reach the webhook with each of its configurations; saving the base keeps every URL.
  - **Kwirth export, the same for every family.** Without credentials, secrets are emptied in every family — providers and plugins included, which used to go out in clear. Routers and logins now travel too, and so does a webhook's base configuration. Only what was **saved** travels: an extension nobody configured carries nothing, not even its defaults.
  - **K8s Deploy** (AI toolset, private marketplace): seven tools that **create, change and delete** workloads — `create_namespace`, `create_deployment`, `expose_deployment`, `set_image`, `set_env`, `create_configmap` and `delete_deployment`. Every one makes its change in **one call**, validated first by the API server (admission, quotas, webhooks): if the API server refuses, nothing is written. A **Protected namespaces** setting (by default `kube-system`, `kube-public`, `kube-node-lease`, `kwirth`; empty = none) makes every tool refuse those namespaces before reaching the API. What it creates is labelled `app.kubernetes.io/managed-by: kwirth-k8s-deploy`, and `delete_deployment` only takes along the Services it created. Without write permissions, each tool says which one is missing. See [K8s Deploy](guide/extensions/aitoolsets/k8s-deploy). **0.2.0** adds `mount_configmap` and `unmount_configmap` (a ConfigMap mounted read-only into a container — *"serve this content"* without leaving the conversation) and a warning when an image has no tag. **0.4.0** makes every kind it handles creatable, changeable and deletable: `create_ingress` publishes existing Services by host and path (HTTPS with a TLS Secret that already exists), checking the Services, ports, class, Secret and that no other Ingress serves the same route; `patch_resource` changes **any field** of a Namespace, Deployment, Service, ConfigMap or Ingress with a merge patch (lists of containers, env, volumes merge by name) or a JSON Patch, and its answer is the diff, before → after; `rollback_deployment` goes back to an earlier revision, like `kubectl rollout undo`; `delete_resource` deletes any of the five, saying what goes with it or breaks. A new setting, **Only patch and delete what this toolset created** (on by default), decides whether the tools that change or delete may touch objects the toolset did not create.
  - **K8s Files** (AI toolset, private marketplace), the first to use `EXEC`: `read_file` (secret) and `write_file` read and write text files inside the containers of a deployment. Before touching a file they say where its path falls — **persistent** on a PVC, **ephemeral** in an emptyDir or the container's own layer (lost when the pod is recreated, and warned), **read-only** on a ConfigMap/Secret mount (refused) — and `write_file` writes in every running pod, once when they share the volume, with a `dryRun` that returns the plan. See [K8s Files](guide/extensions/aitoolsets/k8s-files).
  - **Source Repos Ops** (AI toolset, private marketplace): `propose_change` proposes a change in a GitHub or GitLab repository — the IaC or GitOps source of what runs in the cluster — as a **pull or merge request**: a new branch `iria/<title>-<date>`, one commit, and the PR/MR for a person to review and merge. Each change is an exact find → replace (the text must appear exactly once). One call opens the PR/MR, and the answer gives its link, the repository, the base and new branches and the diff of each file; the review is the PR/MR itself, and a refusal writes nothing. It never pushes to the base branch and never merges. When an emergency fix was already made in the cluster, the PR/MR says so. Git host credentials gain an optional **write token** (`kwirth-common-ai` 0.5.96): the only one this toolset uses, and never used by Source Repos, which keeps reading with its read token. See [Source Repos Ops](guide/extensions/aitoolsets/source-repos-ops).
  - **The write toolsets write in one call, with no confirmation** (K8s Ops 0.4.5, K8s Config & Secrets Ops 0.1.5, K8s Deploy 0.4.4, Source Repos Ops 0.1.4). Each change is made in the call the agent makes, and its answer says what was done. Every K8s Deploy tool makes its change in the call the agent makes: the API server validates it first (admission, quotas, webhooks) and nothing is written if it refuses. `propose_change` opens the PR/MR in the call. Neither has a confirmation step nor a setting for one, and the agent never sees a `dryRun` or a token. A change that must be reviewed belongs to an object managed with IaC or GitOps: the bot proposes it as a PR/MR with Source Repos Ops, and the PR/MR is the review; K8s Deploy warns that a change made only in the cluster to such an object is an emergency fix the next apply or reconciliation undoes.
  - **The write toolsets are a closed catalog of named operations** (K8s Ops 0.6.0, K8s Deploy 0.6.0, K8s Files 0.2.0). No tool changes "any field" any more: every change is its own tool, with typed arguments, and takes the **value it must end in** — asked for what an object already has, it writes nothing and says *"nothing to change"*, so a repeated request never doubles a change. **Removed:** `patch_resource`, `set_image`, `set_env` (K8s Ops' `set_container_image` and `set_container_env` do it), `add_replica` / `remove_replica` (now `scale_workload`, an absolute number, at least 1), `restart_deployment` and `rollback_deployment` (now `restart_workload` and `rollback_workload`, for Deployments, StatefulSets and DaemonSets), and `write_file` (K8s Files only reads). `create_configmap` only creates, and `delete_resource` never deletes a Namespace. **New in K8s Ops:** `rerun_job`, `trigger_cronjob`, `suspend_cronjob`, `set_cronjob_schedule` and `set_autoscaling` — and `scale_workload` refuses a workload an autoscaler manages, naming the autoscaler and its range. **New in K8s Deploy:** `set_service_ports`, `set_service_type`, `set_ingress_rule`, `remove_ingress_rule`, `set_ingress_tls` and `set_labels`. See [K8s Ops](guide/extensions/aitoolsets/k8s-ops) and [K8s Deploy](guide/extensions/aitoolsets/k8s-deploy).
  - **The Kubernetes toolsets say what is missing, and their refusals suggest no other write** (K8s Describe 0.2.4,
    K8s Inventory 0.2.2, K8s Observability 0.1.1, K8s Ops 0.6.1, K8s Deploy 0.6.1).
    - **What is missing.** An object that does not exist is no longer answered with the Kubernetes client's
      *"Unknown API Status Code!"*. The answer says which of three it is:
      - the namespace does not exist (and a missing namespace is no longer listed as an empty one);
      - the name is another kind's, and a Deployment's name passed to a pod tool gets back its pods;
      - or the object does not exist.

      Any other failure is given in the API server's own words.
    - **No other write.** A refusal ends with *"Nothing was changed"* and no longer suggests a tool that would get
      around it, such as *"use set_autoscaling"*, *"use set_configmap_data"* or *"create it first with
      create_namespace"*. Bots followed those suggestions and made changes nobody had asked for.

    See [K8s Describe](guide/extensions/aitoolsets/k8s-describe), [K8s Inventory](guide/extensions/aitoolsets/k8s-inventory), [K8s Observability](guide/extensions/aitoolsets/k8s-observability), [K8s Ops](guide/extensions/aitoolsets/k8s-ops) and [K8s Deploy](guide/extensions/aitoolsets/k8s-deploy).
  - **Source Repos 0.3.2: no guessed branch, and a 404 that says what is missing.** `get_source_file` and `list_repo_tree` take `ref` as optional: without it they read the repository's default branch, and say which. A 404 now says which of the three it is — the repository (or the token cannot see it), the ref (with the default branch), or the file — so an assistant that asked at the wrong branch no longer reports that a file does not exist. See [Source Repos](guide/extensions/aitoolsets/source-repos?id=a-404-says-which-of-the-three-it-is).
  - **Source Repos Ops 0.1.5: the 404 of `propose_change` says what is missing.** Instead of *"GitHub found nothing… (404)"*, the answer says whether it is the repository (or the write token cannot see it), the base branch (with the repository's default branch), or the file at that branch. Nothing is written in any of the three. See [Source Repos Ops](guide/extensions/aitoolsets/source-repos-ops?id=a-404-says-which-of-the-three-it-is).
  - **The `EXEC` capability for AI toolsets.** A toolset that declares `ECapability.EXEC` gets `host.exec.run(namespace, pod, container, command, { stdin, timeoutSeconds })`: a command inside a pod's container, with its output and exit code back. kwirth bounds every run (30 s by default, 120 s at most, 1 MB of output) and traces it with the channel it ran for, never its stdin. It is the most powerful capability a toolset can have, so its card in the manager carries a red **exec** chip. `kwirth-common-ai` (0.5.82) brings `IExecCapability`, `IExecOptions` and `IExecResult`. See [AI toolsets](guide/extensions/aitoolsets/index?id=what-a-tool-receives-when-it-runs).
  - **AI toolset settings.** A toolset declares `configSchema` and the admin fills it in from a new **Settings** tab, beside **Grants**, in the toolset's dialog (**AI toolset: *name***) — one Save for both. Every tool gets the values as `host.config` on **every** call, so a change applies from the next one without a restart; `kwirth-dev.json` takes `aitoolsetConfigs`. Settings are not a security control: the grant is. `kwirth-common-ai` (0.5.81) brings `IAiToolsetInfo.configSchema`, `IToolHost.config` and `TAiToolsetConfig`. See [AI toolsets](guide/extensions/aitoolsets/index?id=settings-how-the-toolset-behaves-here).

  - Pinocchio is now running working with several LLM's through [AI-SDK from Vercel](https://ai-sdk.dev/docs/introduction). It has been tested with OpenRouter, Gemini and Groq. This very first version just audits Kubernetes objects upon creation, but only for information.
  - Improved channel management on front (now added 'cluster' view again).
  - Back channels are now instantiated according to kwirth config (they're on a pre-plugin stated, like providers and front channels). We're ready to start plugin system!!!
  - New `business` provider is up & running, now business data can be ingested into kwirth and sent to channels aiming to take decisions on business data.
  - `pinocchio` channel is triggering wehn business data or Kubernetes artifacts are received.
  - New `metrics` provider (in use by `pinocchio`, we will transition 'metrics' channel to new metrics provider in the near future)
  - New `topology` channel, for (incredibly) seeing and managing your cluster in 3D.
  - **Censor channel**: New channel for real-time LLM-based log analysis. Censor inspects log streams, detects sensitive patterns via configurable regex rules, and forwards findings through the sender system. Supports multiple LLM providers and interactive terminal sessions.
  - **Plugin system**: Channels are now fully decoupled from kwirth core. Plugins bundle a backend and a frontend component into a self-contained package that can be installed, updated, or removed at runtime without restarting kwirth. All previous built-in channels (Log, Ops, Fileman, Echo, News, Trivy, Pinocchio) are now delivered as plugins.
  - **Provider system**: Data sources are now modelled as providers. A provider ingests data from any source (Kubernetes events, metrics, business streams, Kafka topics, OpenTelemetry…) and makes it available to any channel or plugin that subscribes to it.
  - **Sender system**: Outbound notification adapters are now first-class citizens. Nine ready-to-use senders are included: console, file, SMTP email, Resend email, Microsoft Teams, composite (fan-out), timed, tee, and regex-routed. Senders let channels push alerts and messages to external destinations using a unified configuration model.
  - **kwirth-common-ai**: New shared package that abstracts LLM provider integrations (OpenRouter, Gemini, Groq, OpenAI, Mistral…). Used by Pinocchio and Censor to offer a unified model/provider configuration across AI-powered features.

### New UI capabilities

  - **Pluggable themes**: Kwirth now supports installable UI themes. Themes are self-contained packages (bundled as `.tgz`) that can be installed, switched, and removed at runtime without restarting kwirth. The `ThemeManager` exposes a unified API that channels and the shell use to apply color palettes, typography, and component overrides. Three themes ship out of the box: **post-punk** (high-contrast neon-on-black), **plexus** (dark blue grid aesthetic), and **SFY** (a science-fiction inspired palette). Building your own theme requires only a React component that satisfies the `ITheme` interface and a manifest declaring its id and display name.

  - **Pluggable homepages**: The kwirth homepage — the first screen shown after login — is now a pluggable component. Homepage packages expose a React component that receives the full cluster list, connection metadata, metrics helpers, and event stream accessors as props; the shell wires everything and renders whichever homepage is active. The classic **Basic** homepage (CPU, memory, and network sparklines per cluster) ships as the default. **Matrix** is a new homepage that renders a live Matrix-rain canvas backdrop per cluster card, showing real-time CPU / MEM / POD utilisation bars, cluster event streams, and quick-launch buttons for installed channels — all in a monochrome green-on-black aesthetic.

### Five new extension types

Kwirth went from six extension families to **eleven**. Everything below installs, updates and uninstalls at runtime from its own manager, exactly like plugins and providers already did.

  - **Identity providers (IdP)**: SSO is now an extension. Installable connectors for **Google** (OIDC), **GitLab** (cloud and self-managed, OIDC) and **GitHub** (cloud and Enterprise Server, OAuth2), each with its own configuration form. The login page shows one button per configured provider — or a dropdown when there are several — and OIDC claim mapping lets you say which claim carries the user name, the email and the groups, with multi-tenant issuer validation for providers that serve more than one organisation.

  - **Login extensions**: the login page itself is pluggable. A login extension is a branded page — background, colours, copy — that can also **enforce which channels** its users may open, so the same kwirth can present one door to the operations team and a different one, with a reduced channel set, to a business audience. Administrators are never locked out: the admin bypass is always available.

  - **Webhooks**: the inbound counterpart of senders. Where a sender pushes messages out of kwirth, a webhook lets an external system push events **in** over HTTP. Each webhook extension registers its endpoints and tokens, holds several named configurations, and delivers to subscribers under a **strict (webhook, configuration) pair** — so two teams can feed the same webhook through different configurations without seeing each other's traffic. Webhooks can be bundled in packs like any other extension.

  - **Documentation packages**: self-contained docsify sites that kwirth serves itself, with no external host and no internet access required. This guide is one of them. Every core dialog now carries a **help button** that opens the relevant page of the right manual, so documentation is reachable from where the question appears rather than from a bookmark.

  - **AI toolsets**: packaged groups of **tools an LLM can call** — list the pods, describe the failing one, read its logs, check a metric. They are installed like any other extension and then **granted** to the plugins that may use them, which is what makes the capability of an AI channel an administrative decision instead of a property of the code. See [AI toolsets](guide/extensions/aitoolsets/index).

### One manager for every extension family

All eleven families are now managed by **the same dialog**. It is not a coincidence of style: there is a single generic manager driven by a descriptor per family, so a change to how extensions are listed, filtered, installed or configured happens once and reaches all of them.

What it brought along the way:

  - **Origin and state, read at a glance.** Each card separates *where this copy came from* (public catalog, a private marketplace — named — or a local `dev` build) from *what it has now* (how many configurations it holds, whether a pack owns it).
  - **Four ways to configure, one place to open them.** An extension declares whether it wants a typed form, a list of named configurations (with a shared base configuration and export/import), a free JSON editor, or a UI it provides itself. **The gear is disabled when there is nothing to configure**, with a tooltip saying so, instead of opening an empty dialog.
  - **Requirements between extensions.** An extension can declare what it `requires` and what it merely `uses`; the manager resolves that against what is installed and says so on the card, before you wonder why something does nothing.
  - **Restart awareness.** Extensions that own an HTTP route or open a listener declare `requiresRestart`, and the manager warns you when installing, updating **and uninstalling** them.

### Private marketplaces

The extension catalog is no longer a single public list. Kwirth can now read **several marketplaces**, including private ones behind authentication, with the manifest read authenticated **separately** from the package download — which is what a private registry in front of a public CDN actually needs.

  - Supported manifest hosts: **GitLab**, **GitHub** and **Azure DevOps**, each with its own authentication scheme.
  - **Provenance** travels with the extension: every manager shows which marketplace a given copy came from, so an installation assembled from three sources can still be audited.
  - Marketplace credentials are stored as secrets and shown masked with a reveal toggle.

### Security and access control

  - **RBAC declared by the plugin.** A plugin publishes its own scope catalog at runtime, and the core exposes it; the front no longer carries a hardcoded list of scopes. Adding a channel with its own permissions no longer means touching the core.
  - **Admin scope enforced** on the sensitive routes — users, API keys and identity providers — and channel start gated by the channel list of the API key that asks.
  - **Passwords are hashed** end to end: SHA-256 in the browser so the plain password never travels, bcrypt on the server for storage.
  - **Secrets encrypted at rest** with AES-256-GCM when kwirth uses filesystem storage, and a `KWIRTH_STORE` environment variable to place that store where you want it.

### Multi-cluster federation

A channel can now work **across clusters**: a tab opened on one kwirth can reach the channels of another, back to back over WebSocket, reusing the credentials stored for that cluster.

  - **Keepalive** ping/pong on federation links, which both detects silent drops and stops load balancers from closing an idle connection.
  - **Self-healing**: a link that comes back re-starts the remote channel on its own, watched by an instance watchdog, so a reconnection does not leave a live-looking tab receiving nothing.
  - The cluster list each channel receives is **stamped with what it can actually do there** — whether the cluster is reachable and which scopes the stored key holds — so a channel can disable what would fail instead of failing.

### AI, beyond a single channel

  - **AI configuration moved to the core.** Providers and models are configured once, in one dialog, and shared by every AI-capable extension — with a *Load models* action that asks the provider what it offers rather than making you type model ids.
  - More providers: **Anthropic** and any **OpenAI-compatible** endpoint, on top of the existing ones.
  - **Structured vision**: a multimodal helper that returns typed output from an image, not free text.
  - **An agent engine** with tool effects: tools declare whether they read or write, and a read-only agent is denied writes at invocation — the decision is about what a tool *does*, not which package it came from.
  - **AI toolsets are granted per tool.** The ⚙ of each toolset opens its grant: one row per plugin, one column per tool. A plugin gets either **All** the tools (including the ones a future version brings) or only the ticked ones — so `k8s-ops` can be given for scaling a deployment and not for deleting a pod. ⚠️ **Breaking:** the old whole-toolset grants are **not** migrated; after upgrading, every toolset reads *No plugin* and AI channels have no tools until they are granted again. See [AI toolsets](guide/extensions/aitoolsets/index?id=the-grant-dialog).

### Data and storage

  - **`common-sql`**: a shared relational storage service (knex/PostgreSQL) exposed to extensions by the core, with per-consumer pool sizing and a warning when the connection budget is exceeded. Extensions that need real persistence no longer each invent it.
  - **New providers**: `business` (installable, for business data), `http-pull-push` (polls HTTP endpoints and pushes the result to subscribers), and a **Trivy** provider that watches the vulnerability and RBAC assessment CRDs and dispatches them as events.
  - **`provider-debug`**: a channel that shows, raw, whatever a provider is emitting — the quickest way to find out whether a problem is in the provider or in the consumer.
  - The **events provider** now pushes Kubernetes Events as well, so plugins subscribe to one source instead of creating their own informers.

### Themes and homepages, in two tiers

  - **Personal choice**: every user picks their theme and homepage in *User settings*.
  - **Administrative assignment**: an administrator can bind a theme to a *plugin*, so a channel always renders with the look it was designed for, whatever the user's personal preference elsewhere.
  - Homepages show their setup dialog when selected, and the activate/deactivate buttons disappeared from both managers — choosing one *is* activating it.

### Settings, portability and placement

  - **Kwirth settings are persisted** and can be **exported and imported**, so an installation can be reproduced elsewhere instead of reassembled by hand.
  - **Channel placement**: a channel declares how many instances it admits and whether it runs local or remote, and a channel that does not need a cluster at all can declare the `none` view.
  - **Plugin installation config**: plugins can hold their own install-time configuration, editable from the manager.
  - **Update notifications** for every extension type, in every environment.

### Incremental improvements

  - **Magnify — LogSearch: Stop button and better defaults**: The LogSearch panel now defaults to **100 lines** (previously 500) and enforces a hard **500-line maximum**, making searches faster and more responsive. A red **Stop Search** button is available whenever a search is running and cancels it immediately. Cancellation uses a per-search UUID so multiple concurrent searches from the same client can each be stopped independently without interfering with each other. If the LogSearch panel is closed while a search is still running, the search is automatically cancelled on both the frontend and the backend.

  - **Magnify — Open extension managers from the channel**: The Magnify channel's user preferences panel now includes quick-access buttons to open the Plugin, Provider, and Sender manager dialogs directly from within the channel, without having to navigate to the global kwirth settings menu.

  - **Censor — Inference and Audit modes**: The Censor plugin now supports two distinct operating modes selectable at configuration time:
    - `inference` mode (original behaviour): the LLM continuously discovers noise patterns from the incoming log stream and accumulates regex rules to filter them out automatically.
    - `audit` mode: instead of learning noise patterns, the LLM performs a deeper analysis of each batch looking for anomalies, suspicious entries, and policy violations. Findings are surfaced as actionable alerts rather than filter rules.
    The selected mode is stored as part of the session configuration.

  - **Plugin manager — Dependency requirements with version validation**: Plugins can now declare a `requires` list in their manifest. Each requirement specifies the type (`plugin`, `provider`, or `sender`), the component id, and the minimum acceptable version. The Plugin Manager dialog reads these requirements at catalog load time, queries the currently installed components for each required type, and renders a chip per requirement on the plugin card showing what is needed and the minimum version. The **Install** button is automatically disabled if any requirement is unmet; a tooltip explains exactly which component is missing or outdated. This ensures users can never end up with a broken plugin due to a missing dependency.

  - **Plugin manager — Version selection**: The plugin catalog now groups all published versions of each plugin and shows a version dropdown on each card when more than one version is available, letting you choose exactly which version to install instead of always getting the latest.

  - **kwirth version update notification**: Kwirth now checks whether a newer server build is available and shows a non-intrusive notification in the UI, so administrators always know when an upgrade is ready.

  - **Pinocchio — full parity with kwirth's AI provider catalogue (0.2.31)**: Pinocchio used to publish its own hardcoded list of provider types to the config dialog, which had drifted from the one the core actually supports. The result was that a provider of type **`openai-compat`** or **`anthropic`** — created from kwirth's *AI Providers* menu — showed up inside the channel **with an empty Type**, and could not be created from the channel at all (no `openai-compat` option meant no **Base URL** field either). The list now comes straight from `PROVIDERS_AVAILABLE` in `kwirth-common-ai`, so there is a single source of truth. The provider dialog inside Pinocchio also gained the **Load models** button, which asks the core to fetch the provider's model catalogue — the same behaviour as the global *AI Providers* dialog.

  - **Pinocchio — Kubernetes event type filter on artifact triggers**: Artifact triggers can now declare which Kubernetes event type should activate them: `ADDED`, `MODIFIED`, or `DELETED`. Leaving the field blank (or selecting "Any") makes the trigger fire on all three event types. Previously the backend only processed `ADDED` events — `MODIFIED` and `DELETED` were silently discarded. This change makes Pinocchio useful for detecting object mutations and deletions in addition to initial deployments. The event type is configurable both in the Trigger configuration screen and in the Playground's test area. The `creationTimestamp` recency bypass is still applied, but only for `ADDED` events where it makes semantic sense.

  - **Pinocchio — AI tools promoted to `kwirth-common-ai`**: The full set of Kubernetes interrogation tools used by Pinocchio's LLM agent has been extracted from Pinocchio's own backend and moved into the shared `@kwirthmagnify/kwirth-common-ai` package. Any AI-powered plugin can now import and use these tools without duplicating code or taking a dependency on Pinocchio.

  - **New LLM tool: `get_service_yaml`**: A new tool has been added to the `kwirth-common-ai` tool set. Given a namespace and a service name it returns the full Kubernetes Service manifest, equivalent to running `kubectl get service <name> -n <namespace> -o yaml`. It is immediately available to all LLM agents (Pinocchio, Censor…) without any additional configuration.

  - **Type safety: `MetricDefinition` promoted to `kwirth-common-front`**: The `MetricDefinition` class (fields: `metric`, `type`, `help`, `eval`) has been moved from the Metrics channel internals into `@kwirthmagnify/kwirth-common-front`. The `metricsList` field in `IChannelObject` is now typed `Map<string, MetricDefinition>` instead of `Map<string, unknown>`, eliminating a production TypeScript build error and providing full type safety to any channel that works with metric definitions.

  - **Sender — Rate limiting**: Senders now support a configurable rate limit. When enabled, a sender will process at most N messages per time window and silently drop or queue excess messages. This prevents alert storms from overwhelming external notification endpoints (Teams channels, email inboxes, SMTP relay limits). The rate limit is configured per-sender instance and applies before any routing or composition step.

  - **Sender — ISender refactor**: The `ISender` interface has been simplified and made more consistent. The `send` method now receives a unified `ISenderMessage` object instead of positional parameters, making it easier to build composite and routing senders. All nine built-in senders have been updated to the new interface. Custom senders built against the previous interface will need a one-line migration.

  - **Censor — Performance improvements**: A series of targeted optimisations reduce Censor's steady-state memory footprint and CPU overhead. The LLM interface now batches log lines more efficiently before forwarding to the model, the internal rule-accumulation map has bounded growth, and several event-listener leaks that caused memory to grow unboundedly in long-running sessions have been fixed.

  - **Censor — Extended configuration**: A new *display* configuration group has been added to the Censor plugin. It controls how findings are rendered in the channel (show/hide timestamps, severity colouring, maximum visible lines).

  - **Pinocchio — UI improvements**: The Pinocchio playground has been redesigned for clarity. The user prompt area is larger, findings are displayed in a scrollable panel with a one-click **Clear findings** button, and the trigger list has been reorganised so active triggers are immediately visible without scrolling.

  - **Ops channel — Fix one-off command execution (issue #3)**: `EOpsCommand.EXECUTE` was never dispatched by the backend, making one-off (non-interactive) command execution silently unavailable. The dispatch path has been repaired; one-off commands now execute correctly and their output is streamed back to the frontend as expected.

  - **Extension managers — UX improvements**: The Plugin, Provider, and Sender manager dialogs have been reorganised. Cards are larger, the install/remove actions are more prominent, and the status chip (installed version vs. available version) is now consistently shown across all three managers.

## 0.5.40
Minor but powerful features:

  - Provider architecture implemented for the first 3 providers.
  - Pinocchio channel implemented using providers.
  - Docker delivery mode is now running outside cluster without any kwirth installation inside cluster, that is, it is a real out-cluster deployment like KwirthElectron.

## 0.5.21
The change log for this version is quite extensive. What follows is just an excerpt:
  - **Multiple deployment options**: Now you can deliver kwirth in several ways, not just as a Kubernetes pod: **Magnify** (a Desktop application), **Docker** (a standalone dockerized version), and **External** (a setup designed for deploying kwirth directly to your Windows, macOS, or Linux box).
  - Added **Magnify channel**: A full replacement for tools like Lens or K9s.
  - Finished **Trivy channel**: Now the Trivy channel shows more information about your workload, including SBOM and configuration auditing, in addition to exposed secrets and vulnerabilities.
  - Improved performance and security for the **Fileman channel**.
  - **Dark mode** is finally working smoothly (CSS is so annoying...).

## 0.4.127
  - Added **Fileman channel**.
  - Added configurable endpoint for channel use.
  - Added **homepage** including:
    - Cluster details.
    - Cluster usage data.
    - "Last & Fav" tabs and workspaces.
  - Added a **notifier** for sending messages to users from frontend channels.
  - Added `react-file-manager` as a customizable file manager for kwirth.
  - Added a parse listener for parsing `ls` commands in the Fileman channel.
  - Added **Helm chart** installation support.

## 0.4.20
  - **Strong architecture changes**: Introduced internal changes to support different kinds of connections consuming various types of information (not only logs).
  - **Added Channels**: A Channel represents a specific kind of information that kwirth extracts from Kubernetes and sends to clients. The first implemented channels (included in kwirth core) are: **Log, Metrics, and Alert**.
  - **Extensibility**: Kwirth can now be extended by creating new channels that can be loaded at runtime; increasing kwirth's capabilities no longer implies modifying its core.
  - **Instances**: To allow consumers to mix content from different resources, kwirth introduced the concept of "instances" orthogonally with channels. When a client opens a WebSocket for a specific channel type, it can create instances to receive information from different sets of origin resources.
  - **Bearer Tokens**: Since increased capabilities can produce heavy workloads, we introduced specific bearer tokens to drastically simplify workload management when multiple Kubernetes replicas are running in the backend.
  - **Multi-resource selection**: The base frontend application now supports selecting multi-resource objects. For example, you can monitor the CPU usage of three different pods from different namespaces or groups simultaneously.
  - **Data Aggregation**: The metrics section enables aggregating and/or merging data from different objects.
  - **Custom Metrics**: The Metrics channel implements several custom metrics to simplify observability:
    - **kwirth_container_memory_percentage**: Percentage of memory used by the object relative to the whole cluster.
    - **kwirth_container_cpu_percentage**: Percentage of CPU used relative to the whole cluster.
    - **kwirth_container_random_counter**: Accumulated container random values.
    - **kwirth_container_random_gauge**: Instant container random values.
    - **kwirth_container_transmit_percentage**: Percentage of data sent in relation to the whole cluster.
    - **kwirth_container_receive_percentage**: Percentage of data received in relation to the whole cluster.
    - **kwirth_container_transmit_mbps**: Mbps of data sent over the last period.
    - **kwirth_container_receive_mbps**: Mbps of data received over the last period.
    - **kwirth_container_write_mbps**: Mbps of data written to disk during the last period.
    - **kwirth_container_read_mbps**: Mbps of data read from disk during the last period.
  - **Versioned Documentation**: Documentation is now versioned; you can select the specific kwirth version documentation from the sidebar.

## 0.3.160
  - Created `@kwirthmagnify/kwirth-common` for sharing data structures between clients and the kwirth server.
  - Added a new **version detector** on user login to identify backend versions.
  - Added **multi-streaming channels** to WebSockets (required for streaming data other than logs).
  - **New Security System**: Based on differentiating services (log, streaming, operation...) and scopes. By adding the "service" entity, we can now add different data streams like metrics (snapshot or stream) and signaling info (errors, warnings).
  - **Streaming Metric Service**: Includes two scopes: **snapshot** (instant metrics set) and **streaming** (continuous metrics), relative to a Kubernetes artifact (container, pod, deployment, or namespace). Aggregated artifacts will have metrics summed or averaged according to their semantics.
  - This first version of streaming metrics requires establishing a log service to open the WebSocket, but future updates will allow independent or unified WebSockets for all services.

## 0.2.8
  - **Security Redefinition**: Overhauled the API Key / Access Key system for more flexible management.
  - **Status Information**: Kwirth now sends status data (pods added/stopped, Kubernetes errors) through the same socket used for log streams.
  - **Version Info via API**: Clients can now query the version to know which features are implemented.
  - Added `/find` endpoint to perform searches on Kubernetes artifacts.
  - **Kubernetes Operations**: Added permissions-based operations to restart deployments and pods via kwirth.
  - Several UI improvements and a simplified resource selector.

## 0.1
Initial version including:
  - Access to several clusters.
  - Admin user management.
  - API key security for distributed kwirth instances.
  - React/TS frontend.