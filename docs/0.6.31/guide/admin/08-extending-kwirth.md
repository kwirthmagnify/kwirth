# 8. Extending kwirth

Almost everything in kwirth is an **extension**. Channels, data sources, alert destinations, the look and feel, even the login providers — all are packaged units you install, configure and enable from one place, and **most of them take effect immediately**. A few need the core restarted, and they say so: see [When a restart is needed](#when-a-restart-is-needed).

## Extension families

| Family | What it is | Manuals |
|---|---|---|
| **Plugins** | The **channels** — Log, Metrics, Alert, Ops, Fileman, Trivy… | [Plugins](../extensions/index) |
| **Providers** | **Data sources** that feed channels (metrics, events, kafka, otel…). | [Providers](../extensions/index) |
| **Senders** | **Destinations** for output (console, file, email, Teams…). | [Senders](../extensions/index) |
| **Themes** | Visual **appearance** of the UI. | [Themes](../extensions/index) |
| **Homepages** | Custom **landing dashboards**. | [Homepages](../extensions/index) |
| **Identity providers** | **SSO connectors** (Google, Microsoft personal accounts, GitLab, GitHub). | [IdPs](../extensions/index) — see also [IdP integration](07-idp-integration) |
| **Login extensions** | Custom **branded login pages** with per-extension channel enforcement. | [Login extensions](../extensions/logins/index) |
| **Webhooks** | **Inbound HTTP endpoints** that feed external events into kwirth. | [Webhooks](../extensions/webhooks/index) |
| **Documentation** | **Docsify sites** served by kwirth itself (this guide is one). | [Documentation packages](../extensions/docs/index) |
| **AI toolsets** | Groups of **tools** an LLM can call from an AI-enabled channel. | [AI toolsets](../extensions/aitoolsets/index) |
| **DCEs** | **Dynamic core extensions**: shared **objects** kwirth instantiates once and other extensions consume by id — code common to several extensions that does not belong in the core. | [DCEs](../extensions/dces/index) |
| **Packs** | **Bundles** of multiple extensions installed in one shot. Members cannot be removed individually. | [Packs](../extensions/packs/index) |

Each **individual** extension has its own user + admin manual in [Part III](../extensions/index).

## Where to manage them

All families live under **☰ → Manage extensions**:

![Manage extensions menu](../../_media/guide/admin-manage-extensions.png)

Pick a family (e.g. **Plugins**) to open its **manager**.

## The manager (same pattern everywhere)

Every family uses the same manager UI, so once you learn one you know them all:

![Plugins manager](../../_media/guide/admin-plugins-manage.png)

| Element | What it does |
|---|---|
| **Installed *(family)*** | The extensions currently installed, each with its **name**, **version** and a short **description**. |
| **Origin chip** (left) | Where this copy came from: a **cloud** icon for the public catalog, a **padlock** for a private marketplace (the chip names it), or **`dev`** for one loaded from a local development build. |
| **State chips** (right) | What the extension has *now* rather than where it came from — for example **`N configs`** when it holds several named configurations, or **`via pack`** when a pack owns it. |
| **Filter** | Narrow the list by name. |
| **Card / List view** | Toggle between card grid and compact list. The list view is the one to use when you have many of a family: same information, one row each. |
| **Per-item icons** | **Open website**, **Settings ⚙**, **Update ⬆** and **delete/uninstall** (🗑), always in that order. |
| **Update ⬆** | Installs a newer version **over** the one you have, keeping its configuration. It is always on the card, greyed out when there is nothing to do, and its tooltip says which case you are in — **`Update to v0.2.0`** when there is one waiting, **`Up to date (v0.1.4)`** when there is not. See [Updating an extension](#updating-an-extension). |
| **Settings ⚙** | Opens whatever *that* extension declares: a typed form, a list of named configurations, a free JSON editor, or a UI the extension brings itself. **The gear is greyed out when the extension has nothing to configure** — and its tooltip says so, instead of opening an empty dialog. |
| **Install *(family)*** | Add a new one: paste a package **URL** and download it, or **BROWSE…** for a local package file. |
| **Available *(family)*** | A browsable catalog of extensions you can install with one click. Already-installed ones are marked as such. |
| **Tags** | The small chips under the description say what an extension is **for** — `observability`, `log`, `kubernetes`, `ai`, `game`… — whatever its type. An extension carries as many as apply. |
| **Tags filter** | Next to each filter box, one for **Installed** and one for **Available**, each on its own: tick one or more tags to narrow that list. Ticking several shows only what carries **all** of them — `ai` + `kubernetes` is what uses AI on Kubernetes. It only offers the tags that list actually uses; **Clear** gives you the whole list back. |

![The plugins catalog filtered by the observability tag](../../_media/guide/admin-extension-tags.png)

> **Where tags come from.** Each extension declares them, from a fixed list kept by kwirth, so the same idea is
> always spelled the same way. Documentation shows the tags of the extension it documents, and a pack those of
> the plugin it brings. An extension published before tags existed simply shows none.

> **When an extension needs another one.** Some extensions declare what they **require** (for example a plugin
> that only works with a given provider) and what they merely **use**. The manager resolves those against what
> you actually have installed and shows them on the card, so a plugin that will not work until you install its
> provider says so *before* you wonder why it does nothing. A **DCE** goes one step further: an extension that
> requires one is **not installed** until the DCE is there, and the DCE **cannot be removed** while somebody
> requires it — see [DCEs](../extensions/dces/index).

## Install, configure, remove

1. **Install** — from **Available** click an item, or paste its URL / **BROWSE…** a file under **Install**.
2. **Configure** — click **⚙ Settings** on the card. What opens depends on what the extension declares: a **typed form** (one set of fields), a **list of named configurations** (several destinations, several accounts — with a shared *base configuration* when the extension has settings common to all of them), a **JSON editor**, or a **UI the extension provides itself**. If the gear is **greyed out**, that extension has nothing to configure — it is not a failure.

   Wherever it is edited, an extension's configuration is kept in **one Kubernetes Secret per extension**, named `kwirth-<type>-<id>-config` — all of it, not only the passwords, because any field can turn out to be a credential. Secrets come back into the form as they are, masked behind an **eye** toggle, so you can check them without typing them again. To carry configuration to another kwirth, use **☰ Kwirth export** (see [Initial configuration](02-initial-config)).

   **What is saved is checked first.** Every form is checked against what the extension declares: while a **required** field is empty, **Save** stays greyed out and its tooltip names the fields that are missing; anything else the extension refuses — a value outside its list, text where a number goes — is marked in **red** on its field, with the reason underneath, and the dialog stays open. Nothing is stored until it fits.

   Two things you will meet in that typed form:

   - **TEST** — some extensions know how to **check their own configuration**, and then the form offers a
     test button. It sends **what you have typed**, without saving it: you find out whether the credentials
     work *before* committing them, and you can correct and retry without leaving the dialog. The answer is
     the extension's own words — *"Authenticated. 3 subscription(s) in scope"*, or exactly what the provider
     complained about. If an extension only knows how to check what is **already saved**, the button says so
     and asks you to save first. No test button means that extension does not offer the check; it says
     nothing about whether your configuration is right.
   - **Fields that take several values** are a dropdown with **checkboxes**: tick as many as you need and the
     field shows them separated by commas. When the extension can find out the valid values it fills the list
     for you — a cloud provider, for instance, can offer the regions your own account has — and when it
     cannot (no credentials saved yet), the same field falls back to free text, so what you type by hand
     still counts.
3. **Enable / disable** — many extensions have an enabled toggle in their settings; disabled ones stay installed but inactive.
4. **Update** — click the **⬆** icon on the card when it offers a newer version. See below: it is not a reinstall, and it keeps your configuration.
5. **Remove** — click the delete icon on the card. For the families that keep a configuration — plugins, providers, routers, logins, identity providers, senders, webhooks and AI toolsets — the confirmation carries a box, **Also delete its configuration**, **unticked**:
   - **Unticked** (the default): the extension goes, but its configuration Secret **stays**. Installing the same extension again later picks it up exactly as it was — a sender with its destinations, a webhook with the **same URLs** (nothing to paste again at the system that calls it), an AI toolset with its settings and its grants.
   - **Ticked**: the configuration is deleted with it, and a later install starts from scratch. Tick it when you are removing an extension for good.

   A pack's confirmation carries the same box, and it applies to every member the pack removes. The families with nothing to keep (themes, homepages, documentation, DCEs) do not show it.

> **Channels are plugins.** Installing a plugin is exactly how you add or remove the channels users see in the [resource selector](../user/04-selecting-resources). Install the Log plugin and the **Log** channel appears; remove it and it's gone.

> **`dev` mode.** Extensions shown with a **`dev`** badge are being loaded from a local development build rather than a published package — useful while authoring an extension.

> **Pack-owned extensions.** Extensions installed via a pack show a **`via pack`** badge and have their uninstall button disabled. To remove them, uninstall the parent pack from **☰ → Manage extensions → Packs**.

## Updating an extension

Click **⬆** on an installed extension and kwirth installs the newer version **on top of** the one you have.
It is not an uninstall followed by an install, and that distinction is the whole point: **removing an
extension takes its configuration with it**, so upgrading the old way meant writing down your destinations,
your credentials and your named configurations, and typing them back in afterwards. Installing over keeps
all of it — the configuration lives in kubernetes secrets and configmaps of its own, and the update never
touches them.

**Where the new version comes from.** Both places offer it, and they differ in *which* version you get:

- The **⬆ on the installed card** always goes to the **newest** version any of your catalogs offers. This is
  the one to use when you just want to be up to date.
- The **Available** section, through the **version dropdown** on the catalog card, goes to the **version you
  pick**. Use it when you need a specific one rather than the latest.

**Only forwards.** You cannot go back to an earlier version, and the dropdown will not let you: pick one older
than what you have and the button stays greyed out, saying **`Already installed (v0.2.0) — pick a newer
version to update`**. Going backwards would leave the extension's configuration — which nobody rewrites —
built for a version that is no longer there, and that is a worse place to be than the version you wanted to
leave.

**Two things that are not updated this way**, each of which says so in its tooltip instead of failing when
you click:

| Case | Why | What to do instead |
|---|---|---|
| **`dev`** | It is not coming from a catalog at all, but from a local build | Change it in `kwirth-dev.json` |
| **packs** | Installing a pack also refuses if any of its members is already installed, so replacing one means updating everything it brought | Uninstall the pack and install the new one |

### Bundled extensions update like any other

An image such as `kwirth-full` **travels with extensions inside** — its plugins, its providers, its DCEs and
this very guide — and they show up with a **`Bundled`** chip. That chip says where they came from, **not**
that they are frozen: if the catalog has a newer version, you update it from here like anything else, and
you do not have to wait for a new image.

**What the image carries is a starting point, not a ceiling.** Two consequences worth knowing:

- Once updated, the extension **stops being `bundled`** — the chip changes to the marketplace it came from,
  because that is now where it comes from. From that moment it can also be **uninstalled**, which a bundled
  one cannot; uninstalling it brings back the version inside the image on the next restart.
- A restart **never moves you backwards**. On start-up kwirth reinstalls what the image carries only when it
  is **newer** than what is installed, so your update survives restarts and a new image still updates you.

> ⚠️ **Before `0.6.93` this did not work**: the button was disabled with *«Bundled with kwirth — it is
> updated with kwirth itself»*, and the start-up reinstalled the bundled version whenever it **differed**
> from the installed one. Anybody who got past the button —by installing from a URL, say— had their update
> silently rolled back on the next restart. If you ever saw a version you had installed go back on its own,
> that was it.

> **What you end up with is exactly what the new package contains.** An update is a replacement, not a merge:
> whatever the previous version brought and the new one does not is **removed**. If a login extension used to
> ship a background image and the new version drops it, the background goes; if an extension stops declaring a
> configuration schema, its form goes with it. This is deliberate — the alternative is an installation that
> slowly becomes the sum of every version it ever had, showing you things no package on disk can explain.

## When a restart is needed

Most extensions are live the moment you install them. Some are not, and **kwirth tells you**: the extension declares `requiresRestart`, and the manager prompts you after installing, updating or removing it. **Take the prompt seriously** — the extension is installed but not yet running.

The prompt says something different in each of the three cases, because what is actually going on is
different — and after an **update** it is the opposite of what you might assume:

| After | What the prompt tells you |
|---|---|
| installing | the extension **will not work** until you restart |
| uninstalling | the extension **stays active** until you restart — its routes are still mounted, even though it has disappeared from the list |
| updating | the **previous version stays active** until you restart. The extension keeps working; what you are running is still the old one |

That last case is worth reading twice: nothing looks broken after an update, which is exactly why the prompt
is easy to dismiss. kwirth also raises it when the version you are **leaving** declared `requiresRestart` and
the new one does not — the old routes are mounted and cannot be unmounted while the server runs.

**Why.** Installing writes the extension's files and registers it. What it cannot do is reach into a server that is already running and add things to it. Two kinds of extension are affected:

- **Anything that owns an HTTP route** — a provider with its own ingestion endpoint or its own configuration endpoint. The core wires routes into its web server while it starts up.
- **Anything that opens a listener** — a provider bound to a UDP or TCP port, for instance. That happens when the provider is instantiated, which the core also does at startup.

**What it looks like if you skip the restart.** Nothing is corrupt, and nothing needs reinstalling — the extension is simply not wired in yet:

| Extension | Symptom |
|---|---|
| a provider with a configuration endpoint | its **⚙ dialog answers `HTTP 404`** on every action — for example `Failed to create key: Error: HTTP 404` |
| a provider with an ingestion endpoint | whatever pushes to it gets a **404**, so nothing arrives |
| a provider that listens on a port | **the port is not open** and nothing says so — the quietest of the three |

Restart the core and it works. A useful distinction while diagnosing: a **404** means the route is not mounted, while a **403** means it *is* mounted and your accessKey was rejected — two very different problems.

## Developing your own

This guide covers *using and administering* extensions. If you want to **build** one (a new channel, provider, sender, theme, IdP connector or DCE), see the reference developer documentation ([Developing plugins](../../plugins/developing), [providers](../../providers/developing), [senders](../../senders/developing), [DCEs](../extensions/dces/index#writing-your-own)).

---

That completes Part II. For a per-extension reference — what each plugin, provider, sender, theme, IdP and homepage does and how to configure it — continue to **[Part III — Extension manuals](../extensions/index)**.
