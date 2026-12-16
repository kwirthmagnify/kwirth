# 🪄 Pinocchio (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-pinocchio`<br>
> **Icon:** 🪄

## Overview

**Pinocchio** is an **agentic AI analyst** for your cluster. It watches **events** — Kubernetes object changes (a Pod/Deployment/Ingress being **added, modified or deleted**) and **business** events — and, when a **trigger** matches, runs a **multi-step LLM analysis** of the object. The result is a structured verdict: a list of **findings** (each with a severity and remediation), a **Pod Security Standard (PSS)** assessment, a **risk score summary**, an overall **global risk**, and a full Markdown **report**.

Think of it as an on-demand security/posture reviewer: point it at "every new Pod" or "every Ingress change" and let the model flag privilege issues, missing limits, exposed secrets, supply-chain risks and more — with concrete remediation.

> Pinocchio uses the **LLM providers configured in kwirth**, and can run the model **agentically** (multiple **steps** with **tools**) to gather context before it concludes.

## When to use it

- **Automated security review** of new or changed workloads (PSS compliance, misconfigurations).
- **Event-driven analysis** — react to a business event or a K8s change with an LLM assessment.
- **Prototype prompts** safely in the **Playground** before wiring them to a live trigger.
- **Generate remediation** guidance and a shareable report for a given resource.

## Getting started

1. In the resource selector pick your **Cluster**, set **View = cluster** (Pinocchio is a cluster-level channel), choose the **pinocchio** channel and click **ADD**.
2. Open the tab's **⚙️ → Start**.
3. Set up your model and rules: use **Config** to add a **Provider/LLM** and define **Triggers**, or jump into the **Playground** to experiment first.

## The analysis view

Once started, the tab is a live feed of analyses:

![Pinocchio started view](../../../_media/guide/channel-pinocchio-view.png)

The header shows **Events** (how many entries in the feed) and **Status** (started / paused / stopped), plus three actions:

| Button | What it does |
|---|---|
| **Clear** | Clear **my view** (local) or **Clear back** (delete stored analyses for everyone). |
| **Playground** | Open the interactive prompt/trigger workbench (below). |
| **Config** | Open the config menu: **Provider**, **LLM**, **Trigger**, **Import/Export**. |

Each analysis in the feed lists its **findings**, colour-coded by level (**low / medium / high / critical**). Click a finding for its full detail — **control id & name, category** (privileges, identity, network, filesystem, supply-chain, resources, secrets, …), **confidence, risk score, description, evidence, impact, remediation** and **references**. A summary chip under each analysis shows the **PSS** (current → target), the **score summary** (critical/high/medium/low counts) and the **global risk**; click it for the analysis detail (resource, images, controls passed, next steps). A **Report** button opens the full Markdown write-up.

## AI configuration (Providers & LLMs)

Before Pinocchio can analyse anything it needs an **AI provider** and at least one **LLM**. Both are set from the header **Config** menu, and — importantly — this **AI configuration is shared across every kwirth plugin that uses AI** (Pinocchio, **[Censor](censor)**, …). Configure a provider/model once and it's available to all of them.

**Config → Provider** registers an **AI provider** and its **API key/token**:

![AI provider configuration](../../../_media/guide/ai-provider-config.png)

A provider has two separate fields, and the distinction matters:

| Field | What it is |
|---|---|
| **Name** | *Your* identifier for this particular provider instance — it's what you pick later when you define an LLM. You can register several instances of the same kind (`openai-prod`, `openai-lab`), each with its own key. |
| **Type** | Which **SDK adapter** kwirth uses to talk to it: `google`, `openai`, `openrouter`, `mistral`, `groq`, `deepseek`, `anthropic` or `openai-compat`. |
| **API Key / Token** | The credential. Stored in a Kubernetes **Secret**; use the **eye** to reveal it. |
| **Base URL** | Only for **`openai-compat`** — the base URL of the OpenAI-compatible API (must end in `/v1`). The field is always on screen, and disabled for the other types. |
| **Default model costs** | Input/output cost per million tokens **for this provider's models**, used by any model that declares no cost of its own. A default, not a price: each model can override it. |
| **Usage limits** | Ceilings on **this key** — tokens in, tokens out, calls and cost, per day and per month. They apply to every model that borrows the key, and to those that set no limits of their own. |

**`openai-compat`** is the escape hatch for anything that speaks the OpenAI API without being OpenAI: **Huawei MaaS**, **vLLM**, **LM Studio**, an internal gateway… Pick the type, fill in the **Base URL**, and it behaves like any other provider. The screenshot above shows exactly that: a provider named *HUAWEI*, of type *openai-compat*, pointing at a Huawei MaaS endpoint.

**Load models** asks the provider for its catalogue and caches it against that provider (here, *4 models loaded*). It's optional — you can always type a model identifier by hand in the LLM dialog — but it's the quickest way to see what a key actually gives you access to. To move providers between installations, use [Kwirth export / Kwirth import](#moving-your-ai-configuration): this dialog has no import/export of its own.

**Config → LLM** defines the **models** you'll actually select in triggers and the Playground:

![AI LLM configuration](../../../_media/guide/ai-llm-config.png)

Each LLM entry has an **LLM ID** (the name you pick later in triggers and the Playground), a **Provider** (one of the ones you registered above, by its *Name*), a **Model ID** — free text, the provider's own model identifier, e.g. `gemini-2.5-flash` or `glm-5.2` — a **temperature**, and its **input/output cost per million tokens** (used to compute the cost figures you saw in Censor's performance dashboard). By default it **uses the provider's API key**, or you can enter a **specific key** for that model. Manage entries with **New / Remove / Add**.

**The temperature can be empty**, and it is the best choice for models that take none, such as the reasoning ones: kwirth then sends no temperature and the model uses its own.

**Test** makes one real call to the model with what is on screen and tells you whether it answered. It is available as soon as there is a provider and a model ID.

**Costs are per model, always editable.** Within one provider — and on one key — each model costs a
different amount, so the price belongs to the model and not to the credential. Leave a cost **empty** and
the model is charged at its provider's **Default model costs**: the field shows what it is about to
inherit as a placeholder (`1.5 (provider)`). A **0** you type is a *stated* price — free, or self-hosted —
and does **not** fall back to the provider.

**Usage limits** are set the same way, on the right-hand side of the dialog, and are also editable for
every model regardless of whose key it uses. You can cap **tokens in**, **tokens out**, **calls** and
**cost**, per **day** and per **month**; a call goes out only if **no** enabled ceiling has been reached,
whichever it is. Left empty, the **provider's** limits apply.

> ⚠️ **Spending is accounted per API key.** If a model borrows the provider's key, a ceiling you set on
> that model is measured against what **every** model sharing that key has spent — that is what the
> provider bills. It is still the way to stop one model before the shared budget is gone, but it is not a
> private budget for it.

> Because this config is shared, an LLM you define here (say `gemini-31-flash-lite`) is the same one Censor offers in its config — set your models up once.

### Moving your AI configuration

Neither of these two dialogs has an Import/Export button, and that is on purpose: your providers and your
models travel in **Kwirth's own configuration bundle**, together with the rest of the installation.

Go to **☰ → Kwirth export**, and tick **AI providers and models** under *Kwirth* — it is already ticked by
default. You get a single `kwirth-config.json` that the destination takes in through **☰ → Kwirth import**,
where you choose again what gets applied. Having one door instead of two is what keeps the two from
drifting apart: the old per-dialog export wrote its own reduced copy of a provider and, when costs and
limits were added, it quietly stopped carrying them.

> 🔑 **API keys only travel if you ask for them.** The export has an **Include credentials** tick, unticked
> by default — a bundle tends to end up in somebody's downloads folder. Leave it off and everything still
> travels (names, types, Base URLs, default costs, limits), but every key arrives **empty**, for you to
> fill in at the destination. Tick it and the keys go in the file, in readable form: that is what you asked
> for, so keep the file accordingly.

## The Playground

The **Playground** is where you design and test an analysis before turning it into a trigger. You give it an **event** and a **prompt**, **fire** it against the LLM, and inspect the result:

![Pinocchio playground — artifact input](../../../_media/guide/channel-pinocchio-playground.png)

- **LLM tab** — choose the **model**, **Max steps** (agentic iterations), **tools** (and **Auto** tool selection), the **trigger type** (**Business** or **Artifact**), and for artifacts the **Kind** + **K8s Event**; paste the **artifact JSON** (or a business event) and the **system**/**prompt** (Jinja or artifact template).
- **Call tab** — **Apply config**, then **Fire** to run it.
- **IN / OUT tabs** — the exact input sent and the model's output.

The **OUT** tab shows the structured result — here, a live security analysis of a Pod with several findings and a full report:

![Pinocchio playground — analysis output](../../../_media/guide/channel-pinocchio-out.png)

*(The finding text is generated by the LLM, so wording will vary with the model and prompt.)*

Use **Import / Export / Upload / Download** to move configs around, and **Save** to persist the current setup as a **trigger**.

## Triggers

Triggers decide **when** Pinocchio runs and **what** it does. Manage them in **Config → Trigger**:

![Pinocchio trigger config](../../../_media/guide/channel-pinocchio-triggers.png)

### What a trigger matches

Each trigger has an **ID** and a **type**:

- **artifact** — fires on a **Kubernetes object change**. You set the **Kind** (Pod, Deployment, DaemonSet, StatefulSet, ReplicaSet, Job, CronJob, Service, Ingress, HTTPRoute…) and the **K8s Event** that arms it: **ADDED**, **MODIFIED** or **DELETED**. Example: *artifact · Pod · ADDED* runs every time a new Pod appears.
- **business** — fires on an incoming **business event** (from the Business provider), matched by **space / type**.

### Versions

A trigger holds one or more **versions** — variations you can keep side by side (e.g. a cheap fast model vs. a thorough one) and enable independently. Each version has:

| Field | Meaning |
|---|---|
| **Enabled** | Whether this version actually runs when the trigger fires. |
| **Action** | What to do with the verdict: **inform** (post findings only), **cancel** (reject/deny the change) or **repair** (attempt a fix). *cancel/repair act on the cluster — see the note below.* |
| **LLM** | Which model to use (from your shared [AI configuration](#ai-configuration-providers--llms)). |
| **Steps** | Maximum **agentic steps** — how many tool-using iterations the model may take before it must conclude. |
| **Tools** / **Auto** | Which **tools** the agent may call to gather context; **Auto** lets it choose tools by itself. |
| **Prompt type** | **Jinja** (a templated prompt rendered with the event data) or **artifact** (the raw object is the input). |
| **System** / **Prompt** | The system prompt and the analysis prompt/template. |
| **Spaces** | For business triggers, which spaces this version applies to. |

Use **New / Clone / Remove / Add** to manage triggers and their versions. The safest workflow is to **prototype in the [Playground](#the-playground)** and **Save** the tuned setup straight into a trigger.

## Configuration import / export

Everything Pinocchio needs — **triggers**, their versions, and the list of **LLMs** — can be moved as JSON via **Config → Import / Export**. Use it to promote a tuned setup from a test cluster to production, to back up your triggers, or to share a rule set with a teammate. *(The AI **providers** and **models** themselves are shared across plugins, so they do not travel here: they go in Kwirth's own bundle — see [Moving your AI configuration](#moving-your-ai-configuration).)*

## Admin guide

- **Install / remove:** **☰ → Manage extensions → Plugins** → install **Pinocchio**.
- **LLM required:** configure a **Provider/LLM** (Config → Provider / LLM). Analyses consume tokens against that provider.
- **Permissions (scopes):** **`none`** and **`cluster`**. As a cluster-level analyst, Pinocchio needs **`cluster`** to observe cluster events. See [Security & permissions](../../admin/04-security-and-permissions).
- **Source:** Kubernetes.

## Notes

- The **cancel** and **repair** actions can **act on the resource**, not just report — treat triggers that use them as privileged automation and review their prompts carefully.
- Findings are **LLM-generated**: use them as expert guidance, and verify critical actions. The **Playground** is the safe place to tune a prompt until its verdicts are reliable.
- **Clear back** deletes stored analyses for **all** connected users — prefer **Clear my view** for a local tidy-up.

---

← Back to [Plugins (channels)](index)
