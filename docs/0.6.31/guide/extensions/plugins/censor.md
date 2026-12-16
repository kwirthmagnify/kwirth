# 🖍️ Censor (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-censor`<br>
> **Icon:** 🖍️

## Overview

The **Censor** channel is an **LLM-powered log noise-filter and redactor**. It watches a stream (container **logs** and/or **business** events), sends batches of lines to a Large Language Model, and asks it to produce **regular expressions** that match **noise** (repetitive, low-value lines) and **sensitive data** (secrets, tokens, PII). Those regexes are then applied **locally** to every subsequent line — so the vast majority of traffic is filtered **without** ever reaching the LLM again.

The result is twofold:

- **Massively less log volume** forwarded downstream (with a live estimate of the **cost saved**, e.g. on DataDog ingestion/indexing).
- **Sensitive/among noisy data caught** and flagged before it leaves the cluster.

> Censor uses the **LLM providers configured in kwirth** (see [AI configuration](#ai-configuration-shared-across-plugins)); you choose which model to use per config.

## When to use it

- **Cut logging cost** — drop repetitive noise before it hits a paid log platform, and *measure* the savings.
- **Redact secrets/PII** — detect leaked credentials, tokens and personal data in log lines.
- **Auto-derive filters** — let the LLM propose the regexes you'd otherwise hand-write, then keep or tune them.
- **Audit a noisy app** — point Censor at a workload and see what it's actually emitting.

## Getting started

1. Select your scope. Censor is **resourced**, so pick **one or more pods/containers that actually write to stdout** — for a quick demo, **kwirth's own pod** (namespace `kwirth`) is a reliable, chatty source. Choose the **censor** channel and click **ADD**.
2. Open the tab's **⚙️ → Start**. A small **Censor** dialog asks for **visible line limits** (how many LLM input/output lines to keep in the UI); press **Start**.

![Censor start dialog](../../../_media/guide/channel-censor-setup.png)

3. Open **⋮ → Config**, pick or create a **configuration** (which LLM, prompt, what to ingest — see [Configuration](#configuration-the-config-dialog)), make one **Active**, then press **Start** in the header to begin **analysis**.

## The topbar

Once started, the topbar drives everything:

![Censor topbar and logstream](../../../_media/guide/channel-censor-logstream.png)

| Element | What it is |
|---|---|
| **Processed / Pending** | Lines processed so far and lines waiting to be handled. |
| **Session chip** (e.g. `eager_stream`) | The name of this **ephemeral analysis session**. |
| **Config selector** (`All configs` ▾) | When several configs are active, each runs as its own **runner**; pick **All configs** to see the aggregate, or a single runner to focus on it. |
| **Active config info** | Next to the selector: the active config's **name (version)** and the **provider / model** it uses (e.g. `log-filter-general (v3)` · `google / gemini-3.1-flash-lite`). |
| **inference / audit switch** | **inference** = apply the filters to the live stream (redact/drop). **audit** = observe and flag only, without filtering — use it to *see what would be caught* before committing. *(Locked while analyzing.)* |
| **Start / Stop** | Start or stop the **analysis**. |
| **⋮ → Config** | Open the configuration dialog. |

### Auto start

There are **two** starts, and they are different things:

1. **Starting the channel** — the tab itself. That is Kwirth's, and it happens when you add the tab and press its Start, when a channel opens automatically at login, or when you restore a workspace. It brings the channel up: censor inventories the objects that match your configs (the **Objects** tab) and waits.
2. **Starting the analysis** — the **Start** in censor's own topbar. This is what opens the log streams and begins spending LLM calls.

**Auto start what's ON** chains the second to the first. It is a **single switch for the whole channel**, under the configs list in **⋮ → Config**: with it on, the moment the channel is up censor **begins analyzing on its own**, with every config that is **ON**, exactly as if you had pressed **Start**. It does not matter how the channel came up — by hand, at login, or restoring a workspace: censor only cares that its channel is running.

Details worth knowing:

- It is **one switch, not one per config**. What it starts is whatever is **active** at that moment (the configs with the **ON** chip), so activating or deactivating a config is what decides whether it takes part. The topbar's **Start/Stop** keeps governing everything, as always.
- It is **not** part of a config, so it does **not** travel in [Import / Export](#import--export): it is a preference of this installation.
- If **no** ON config has a source configured (no logstream and no business sources), it does **not** auto start — the analysis would be "running" without being able to receive a single line, which is also why the **Start** button stays disabled in that case.
- The **inference / audit** mode is taken from the config itself, so an unattended start behaves exactly as that config is set up.
- Combined with a channel that opens by itself (login or workspace), this means **analysis running with nobody watching**, and LLM calls being spent. That is the point of the option, but it is worth deciding deliberately.

## The analysis view (tabs)

The tabs break the pipeline apart. Counts update live.

### Objects

The **inventory** of pods/containers this session covers: every container matched by the active configurations (or, in a resource view, every container you selected). An object stays on this list while it matches — it does **not** disappear because its log stream had a hiccup.

The list **keeps up with the cluster on its own**, with no refresh: in a **cluster** session a pod created after you opened the tab joins the inventory as soon as Kubernetes reports it, and in **any** session a pod that goes away leaves the list and its stream is closed. Which is what you want from a deployment that scales or a rollout that replaces its pods — the objects that appear are analyzed too, without reopening the channel.

Each row carries a dot with the state of its **log stream**, which is a separate thing from being inventoried:

| Dot | State | Meaning |
|---|---|---|
| ⚪ | **not analyzing** | Inventoried, no log stream open. Censor opens streams **only while the analysis is running**, so this is the normal state before you press **Start** (and after **Stop**) — nothing is being read from Kubernetes. |
| 🟢 | **streaming** | The log stream is open and its lines are feeding the runners that cover this object. |
| 🟡 | **reconnecting** | The stream closed or could not be opened, and censor is retrying with a growing delay. Kubernetes closes `follow` streams on its own fairly often, so a brief amber is normal and recovers by itself. |
| 🔴 | **stream failed** | Censor gave up after repeated failures (for example the container never accepts a log request). The object stays listed so you can see it is **not** being analyzed; restarting the analysis retries it.

So an object listed in ⚪ means "this would be analyzed", and 🟢 means "this is being analyzed right now".

### Regex — the filters in force

Each row is a filter with its **match count**, its **% of total matches**, and an **origin** badge: **L** (LLM-generated), **M** (manual) or **H** (hybrid). Here the model spotted a repetitive kwirth log line and generated a regex that filters it — 5 matches, 100%, origin **L**:

![Censor regex tab](../../../_media/guide/channel-censor-regex.png)

The toolbar lets you **＋ add a regex by hand**, **sort by matches**, **download CSV**, **clear**, and toggle **Autoscroll**. Delete a rule with its bin icon (when a single runner is selected).

### Logstream / Business

**Logstream** shows the raw log lines received (pod/container + text); **Business** shows received business events. (The topbar screenshot above is on the Logstream tab.)

### LLM Input / LLM Responses

**LLM Input** shows the exact **batches** sent to the model — one block per call (`Call #1 — N lines`):

![Censor LLM input tab](../../../_media/guide/channel-censor-llminput.png)

**LLM Responses** shows the model's raw responses.

### Issues

Lines the model **flagged** (e.g. detected secrets/PII or worrying errors), each with **tags** and an explanation. Filter by tag (**Any / All**), export CSV, and hit **＋** on any issue to turn it into a regex.

### LLM Errors

Any errors returned by the model, with the offending input.

### Performance & cost

The payoff, quantified: lines **processed vs. sent to LLM vs. filtered**, the **savings %**, **tokens in/out** and **est. tokens saved**, live **rate gauges**, an estimated **cost** (from the model's price per million tokens), and a **DataDog** ingestion/indexing projection for *all logs vs. filtered vs. remaining*. Here, **5 of 6 lines filtered = 83 % savings** after a single LLM call:

![Censor performance and cost dashboard](../../../_media/guide/channel-censor-performance.png)

## Configuration (the config dialog)

Open **⋮ → Config**. The left panel is your **library of configs**; the right panel edits the selected one across five tabs.

### Configs list & activation

![Censor config — General tab](../../../_media/guide/channel-censor-config.png)

- Each config has a **Name** and a **Version**; the **Active** ones show an **ON** chip.
- **Activation is per-config** via the **Active** switch (General tab). **Several configs can be active at once** — each active config runs as an independent **runner** (see the topbar's **All configs** selector), so you can, say, run a cheap fast filter and a thorough one side by side.
- **New** starts a blank config; **Delete** removes the selected one; **Add/Update** saves your edits into the list; **OK** persists everything and restarts the runners atomically.
- Under the list, **Auto start what's ON** is a single switch for the whole channel — see [Auto start](#auto-start).

### General tab

| Field | Meaning |
|---|---|
| **Name / Version** | Identify the config; you can keep multiple versions. |
| **Active** | Whether this config runs as a runner. |
| **LLM** | Which model to use (from the shared [AI configuration](#ai-configuration-shared-across-plugins)). |
| **Temperature** | Model temperature (0–2). Lower = more deterministic. |
| **Batch** | **Fixed** or **Auto** batch sizing. |
| **Batch size** | Lines per LLM call (the *initial* size in Auto mode). |
| **Min size** | *(Auto only)* smallest batch the auto-sizer will use. |
| **Max line (0=∞)** | Truncate lines longer than this before sending (0 = no limit). |
| **Timeout (s)** | How long to wait filling a batch before sending it anyway. |

### Prompt tab

![Censor config — Prompt tab](../../../_media/guide/censor-config-prompt.png)

- **System prompt (optional)** — leave empty to use kwirth's default noise-filtering prompt, or supply your own (e.g. an "SRE + security" analyst persona).
- **Output example (JSON)** — pins the **shape** of the model's response so Censor can parse it reliably. It **must be valid JSON with double quotes** (the editor validates as you type).

### Logstream tab

![Censor config — Logstream tab](../../../_media/guide/censor-config-logstream.png)

- **Enable logstream ingestion** — turn on log ingestion for this config. *(Until at least one active config enables this — or has business sources — the header **Start** stays disabled.)*
- **Audit all objects** — ingest **every** object's logs. Turn it **off** to add specific **sources** instead, each by **Namespace**, **Pod regex** and/or **Label selector** (**Add source**).

### Business tab

![Censor config — Business tab](../../../_media/guide/censor-config-business.png)

Ingest **business** events instead of / alongside logs. Each source is matched by **Space**, **Type** and a **Path** (dot-notation into the event payload), with an optional **TS** (add-timestamp) toggle. **Add source** for more.

### Sender tab

![Censor config — Sender tab](../../../_media/guide/censor-config-sender.png)

Optionally route the censored output to a configured **[sender](../senders/index)** — pick a `senderId::configName` from the **Sender config** dropdown.

### AI configuration (shared across plugins)

The **LLM config** and **Provider config** buttons at the bottom of the dialog open kwirth's **AI configuration** — and this is **shared by every plugin that uses AI** (Censor, **[Pinocchio](pinocchio)**, …). A provider/model you set up here is immediately available to all of them.

- **Provider config** — register an **AI provider**: a **Name** of your choosing, a **Type** (the SDK adapter — including `openai-compat` plus a **Base URL** for OpenAI-compatible endpoints such as Huawei MaaS or vLLM), its **API key/token**, the **default costs** of its models and the **usage limits** of the key.
- **LLM config** — define the **models** (LLM id, provider, model, temperature, cost per million tokens and usage limits) you then pick in the **General** tab. Costs and limits are editable for **every** model — empty means "the provider's". An empty **temperature** means the model's own: none is sent.

**Load models** (Provider config) lists what the key gives access to, and **Test** (LLM config) makes a real call to check the model answers. Both work from here exactly as from kwirth's own ☰ menu.

See the walkthrough (with screenshots) in **[Pinocchio → AI configuration](pinocchio#ai-configuration-providers--llms)**.

### Import / Export

To promote a tuned filter set from a test cluster to production, use **☰ → Kwirth export**, the same door every extension uses: censor is its own entry in the file, next to the AI providers and models it relies on.

🔴 **Importing replaces.** What you end up with is exactly what the file carried: configs the destination had and the file does not mention **are removed**.

> This dialog used to have its own **Import/Export** button. It is gone — it was a second door onto the same store, and it *merged*: it put the file's configs on top of the existing ones, matching by name and version, without removing any. The bundle replaces, so the same content left the system in two different states depending on which button you pressed.

## Admin guide

- **Install / remove:** **☰ → Manage extensions → Plugins** → install **Censor**.
- **LLM required:** configure a **Provider/LLM** (via the config dialog's **Provider config / LLM config**). Costs accrue against that provider — tune **batch size** and **temperature** accordingly.
- **Permissions (scopes):** standard resource scopes — **`view`**, **`filter`**, **`cluster`**. See [Security & permissions](../../admin/04-security-and-permissions).
- **Source:** Kubernetes.

## Notes

- Only the lines the regexes **don't** already match are sent to the LLM, so cost **drops over time** as the filter set matures — the Performance tab shows this directly.
- Treat flagged **Issues** as real findings: a detected secret is a leaked secret. Rotate it and add a filter.
- Configs are **portable** — they travel in **☰ → Kwirth export**, and importing **replaces** what is at the destination.

---

← Back to [Plugins (channels)](index)
