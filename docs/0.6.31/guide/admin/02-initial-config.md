# 2. Initial configuration

Once kwirth is [deployed](01-deployment), a few things need attention before you hand it to users: the **admin account**, the **master key**, and a couple of **base settings**.

## First login and the admin account

Kwirth ships with a single built-in **admin** account:

- **User:** `admin`
- **Password:** `password`

The **first time** you log in, kwirth **forces you to change this password** — you cannot proceed until you do. Do it immediately.

> **Example — first boot.**
> 1. Open kwirth and log in as `admin` / `password`.
> 2. Kwirth refuses to continue and asks for a new password.
> 3. Set a strong password and confirm. You are now in, and the default credentials no longer work.

The built-in admin account is special mainly because it exists from the start: it carries the **`admin` scope** (which unlocks all the security menus — user, API and IdP management) plus the **`cluster` scope** (which some channels require). "Admin" is a **scope**, though — you can grant it to other users too, so you can have **several administrators** (see [User management](03-user-management)). Users without the `admin` scope never see the security menus.

## The master key

The **master key** is the secret kwirth uses to **sign the access keys** it issues to clients. Anyone who knows it could forge access keys, so it matters.

- It **no longer has a hardcoded default**. When you don't set one, kwirth generates a random key on the first boot and keeps it in the store, so there is no shared, publicly known key to forge against.
- Set your own at deploy time — Helm `masterkey`, External `--masterkey`, or the `MASTERKEY` environment variable — when you need a **stable, known** key: to issue API keys from outside, to keep the same key across a store that is not durable, or to encrypt the on-disk store with a key held **outside** the volume (a random key generated next to the store does not protect it from someone who can read the volume).

> **Security:** treat the master key like a signing secret. Set a strong, unique value **before** exposing kwirth to users, and store it somewhere safe (a Kubernetes secret / your secrets manager). Changing it later invalidates access keys already issued.

## Base settings from the UI

Two small settings are worth knowing, both reached from the **☰ main menu**.

### User settings (personal)

**☰ → User settings** holds *your own* preferences — currently the **keep-alive interval** used while you work with kwirth:

![User settings dialog](../../_media/guide/admin-user-settings.png)

### kwirth settings

**☰ → kwirth Settings** configures **kwirth itself** —the one you are in, whatever cluster the resource selector shows—, as opposed to your personal preferences. Its **General** tab holds two settings, each in its own card that says what it does, when a change applies and where the value comes from when it is not set here:

![Kwirth settings dialog](../../_media/guide/admin-kwirth-settings.png)

| Card | Setting | When a change applies |
|---|---|---|
| **Cluster metrics** | **Cluster metrics read interval (seconds)** — how often kwirth samples the CPU and memory of nodes and pods. Every chart and metrics channel is fed from these samples | On the next sample: the [Metrics provider](../extensions/providers/metrics) picks it up on its next read, no restart needed |
| **Previous container log** | **Previous container log lines to keep (on startup)** — how many lines of its previous container's log kwirth reads after a restart, to show them in the About dialog and send them through the sender chosen in [Notifications](#notifications) | From the **next restart**: the log is read once, at startup. Only when kwirth runs inside the cluster |

What you save here is **stored by kwirth and survives a restart**.

Managing these settings requires the **`admin`** scope; without it the dialog will tell you so instead of loading.

The other tabs are covered below: [Notifications](#notifications), the [log](#how-much-kwirth-writes-to-its-log), [marketplaces](#adding-your-own-marketplace), [package registries](#package-registries), [Login access](#login-access) — where kwirth can be logged into from — and [Portability](#merging-several-configuration-files), which merges configuration files.

> Both can also be set at deploy time: the interval with Helm `metricsInterval` (`METRICSINTERVAL`), the lines with Helm `previousLogLines` (`PREVIOUSLOGLINES`). Precedence is: what you save in this dialog wins; otherwise the deploy-time value; otherwise the default (15 seconds and 1000 lines). So the Helm value acts as the starting point until somebody changes it here.

### Notifications

The **Notifications** tab of the same dialog decides what kwirth **tells somebody through a sender** — Slack, Teams, email or any other [sender](../extensions/senders/index) you have installed and configured. Each notice is a **sender** and then one of **its** configurations; the second picker only lists the configurations of the sender chosen, and choosing *(none)* means nobody is told that way.

![The Notifications tab of the kwirth settings dialog](../../_media/guide/admin-kwirth-settings-notifications.png)

| Notice | When it is sent | What it carries |
|---|---|---|
| **Previous container log** | When kwirth starts and finds that its previous container left a log behind — a restart, clean or not. Without a sender it is only shouted into the core log, which nobody reads at four in the morning. | Why the previous container ended, how many restarts, and the last **N** lines of its log (**Lines to send**, 200 by default). How many lines are *kept* is set in the **General** tab and read once at startup. Explained in full in [Deployment](01-deployment). |
| **Access requests (signup)** | Each time somebody asks for access through an Identity Provider that allows [signup](07-idp-integration#signup-access-requests). Administrators are already told when they log in; this reaches the ones who are not logging in. | Who asked (name and email), through which IdP, why — if they said — and where to review it. Approving is done in kwirth, never from the message. |

A notice that cannot be delivered (a sender that is down, a webhook that refuses it) is written to kwirth's log and **changes nothing else**: the restart is still recorded, the access request is still waiting for you.

### How much kwirth writes to its log

The **Log** tab of the same dialog decides how talkative kwirth's own log is. It does not change *what* kwirth does, only what it tells you about it.

![The Log tab of the kwirth settings dialog](../../_media/guide/admin-kwirth-settings-log.png)

The log is split into six **components**, which is the tag you see in every line — `[core]`, `[chan]`, `[prov]`, `[send]`, `[auth]`, `[stor]`. Each one is given a minimum **level**, and it writes from that level upwards:

| Level | What it writes |
|---|---|
| Trace | everything, including the detail that is only useful while debugging |
| Info | the usual: what is starting, what is installed, what is connecting |
| Warnings and errors | only what is not going well |
| Errors only | only what broke |
| Off | nothing |

Everything starts at **Info**. Turn a component down when its noise is getting in the way, and up when you are chasing something in it.

> **An error is always written**, whatever level its component is set to — even `Off`. The filter is there to lower the noise, not to hide a failure that nobody then finds out about. So turning a component off is safe: you will still learn when it breaks.

#### Turning up one channel, not all of them

Under each component you will find **whoever writes under it**: your plugins under Channels, the producers under Providers, and so on. Each can be given a level of its own, and it **wins over its component's**.

That is what lets you debug one thing without drowning in everything else. To follow a single plugin in detail, leave **Channels** at *Warnings and errors* and set **that plugin** to *Trace*: it will write its detail while the rest stay quiet. When you are done, put it back to *Same as chan* and it follows its component again.

> The list only shows what has actually written since kwirth started. A plugin that has never been opened has never had a logger, so there is nothing of its own to configure yet.

Changes apply **immediately**, with no restart — which is the point, because the log is exactly what you turn up while something is going wrong, and restarting would take the problem away with it. **Reset to defaults** puts the whole tab back to Info; it only affects the log, and nothing is saved until you press OK.

**Colour the output (ANSI)** adds colour codes to each line. They help when you are reading the log on a terminal and get in the way everywhere else: collected into a file or forwarded to a log service, they travel as rubbish in the middle of the message.

### AI: the providers, the models, and what they are allowed to spend

Several channels use an LLM — Pinocchio analyses workloads with one, Censor reads logs with one, Agora answers with one. They do not each carry their own: kwirth holds the **providers** (☰ → *AI providers*) and the **models** (☰ → *AI models*) once, and every channel uses those.

A **provider** is an account with an LLM vendor: its type, its API key, and — for OpenAI-compatible endpoints — its base URL. A **model** points at one of those providers and adds the model id and, optionally, the temperature and what a million tokens cost in and out.

Both dialogs let you check the entry before relying on it, from here and from any extension that opens them (Pinocchio, Censor…):

- **Load models**, in *AI providers*, asks the vendor which models your key can use.
- **Test**, in *AI models*, makes one real call to the model with what is on screen, and says whether it answered. It needs a provider and a model id, nothing else.

**Leave the temperature empty unless you have a reason to set it.** Empty, kwirth sends none and the model uses its own. Some models, the reasoning ones above all, do not take a temperature: give them one and the AI library drops it, and the log says which setting was dropped and why. A **0** is a temperature, not an empty field.

#### Putting a ceiling on the spending

Kwirth can **stop** calling an LLM when it has spent enough. The limits live where the key lives, because the key is what the vendor bills:

- On a **provider**, they cover every model that borrows its key. Two models on the same key share one budget, exactly as the invoice does.
- On a **model**, only when it has a **key of its own**. With a borrowed key the budget is the provider's, and the dialog says so instead of offering a ceiling that nothing would enforce.

Four units, each switched on or off by itself: **cost**, **calls**, **input tokens** and **output tokens**. Each one takes a ceiling **per day**, **per month**, or both. Under each field you can see what has been spent so far in that window.

**The rule is one**: a call goes out only if **no** enabled ceiling is reached. Whichever is passed first blocks it, whatever unit it was, and the channel is told which.

> ⚠️ **A calls ceiling stops the call that would exceed it. A tokens or cost ceiling stops the *next* one.**
>
> This is not an implementation shortcut: the model reports how much it consumed **with its answer**, never before. So the call that crosses the line has already been made and already been paid for, and what the ceiling prevents is the one after it. If you need a hard wall, limit **calls**.

Turning a limit **off** is not the same as deleting it: the numbers stay, so switching it back on does not mean working them out again.

The windows reset by themselves — a new day and a new month start at zero, with nothing to press.

#### What the person using the channel sees

The block is always written to kwirth's own log, with the unit, the window and the figures:

```
[core] [WARN] AI call BLOCKED: the day limit of calls on llmkey is reached (3 of 3)
```

What reaches the **screen** depends on the channel. Agora, being a conversation, answers in the chat that it has no quota left and that an administrator can raise it. Channels that show their errors show it as an error. ⚠️ A channel that quietly ignores a failed AI call will quietly ignore this one too — the call is still blocked and still logged, but nobody is told in the browser.

#### Where the counters live, and what they cover

With **SQL configured**, the counters are in the database and survive a restart. Without it, kwirth counts **in memory** — it says so at startup and in red in the dialog — and those totals go back to zero every time the process restarts. Kwirth works without a database, so the choice is counting imperfectly or not limiting at all.

> ⚠️ **The ceilings are of THIS kwirth.** Each cluster runs its own kwirth, makes its own calls and keeps its own counters, and they are deliberately not shared: clusters may not even be able to reach each other, and pointing them all at one database would tie together things that are independent today.
>
> So if the **same API key** is configured in several kwirths, the vendor bills it whole and no single kwirth sees that total. A ceiling for the whole fleet belongs where the key does — in the **quota of the LLM vendor itself**, which is the only place that can see it.

### Taking the configuration to another kwirth

**☰ → Kwirth export** takes this installation's configuration to a file, and **☰ → Kwirth import** applies one that comes from another kwirth.

![The kwirth portability dialog](../../_media/guide/admin-kwirth-portability.png)

It carries kwirth's own settings — metrics interval, log levels, marketplaces and package registries — the shared AI providers and models, and **what each extension stores**: its rules, its connections, whatever it considers its own configuration. Kwirth does not look inside: each extension decides what of its own travels, which is why an extension that has not adopted that contract yet appears in the list with the reason instead of silently going missing.

An extension's entry actually has **two halves**, and it is worth knowing which is which. One is what *kwirth* keeps about it — the configuration you edit from its **Configure** cog (plugins, providers, routers and logins alike), a sender's or webhook's named configurations together with their shared base, an identity connector's instances, an AI toolset's grants and settings — and the other is what the *extension* keeps on its own account, in its own store. Most of the first half travels from the day an extension is installed, without its author having done anything; the second only travels if the extension implements it. Of the first half, only what was **saved** travels: an extension nobody configured carries nothing, not even its defaults, so importing never configures at the destination something nobody configured at the source.

That split is why some entries appear in **amber**, saying that only their installation configuration will travel. It means kwirth has the first half and could not ask for the second, because that extension is not running in this installation — a channel hosted by a *different* kwirth, or a provider that nothing is using here. The entry is still exported, because leaving it out would lose the half kwirth does have, but the file will not say what is missing from it. So the warning is shown **before** you export, not after.

Credentials are **left out unless you tick them**. A file with tokens and passwords inside ends up in somebody's downloads folder, so by default the secret fields travel **empty** rather than omitted — the destination can then see which ones it has to fill in. That holds for every kind of extension alike, the passwords of providers and plugins included. Note what that means for the AI entries, where the secret is the whole point of some of them: leaving the tick off never removes a provider or a model from the file, it only blanks its key. Everything else — the name, the type, the Base URL, the default costs, the usage limits — travels either way.

This is the **only** way the AI providers and models move between installations: their dialogs have no import/export of their own, precisely so that there is a single door onto a single store.

Importing shows you **what would happen to each entry before anything is applied**: what is going in, what is not installed here (kwirth installs nothing on import), and what cannot receive configuration. Nothing is written until you press Import.

> ⚠️ **What arrives is what gets stored, blanks included.** If you export without ticking credentials and then import that file, the secret fields arrive empty and are saved empty — the passwords, tokens and keys at the destination are replaced by nothing. It is deliberate: whoever imports credentials imports what the file carries, and the alternative ("an empty field means leave the old one alone") makes it impossible to ever clear one. When you are moving a configuration onto a kwirth that already has credentials in it, either tick the box when exporting or expect to fill them in again.

### 🔴 Importing REPLACES

The same rule holds for every entry in the file, and it is worth stating plainly because it is the one that surprises people: **what you end up with is exactly what the file carried**.

An extension's sending configurations, a connector's identity instances, a plugin's rules — whatever the destination had and the file does not mention **is removed**. Importing is not "add these to what I have"; it is "leave this kwirth like the one the file came from".

That is the point of the whole thing. An import that sometimes replaced and sometimes merged would force you to remember which extension does which, and nobody can; worse, two kwirths would never actually end up alike, because the destination would keep its own leftovers on top of whatever arrived.

The preview is where you check this **before** anything is written. And there is one limit, on purpose: an entry the file does not mention **at all** is left alone. A bundle that says nothing about your senders is not a bundle that wants them gone — only what it does mention gets replaced.

> If what you want is to add a configuration without touching the rest, do not use the bundle for it: open that extension's own dialog and add it there.

Finally, the file declares the format it was written in, so a kwirth that is **older** than the one that produced it says it cannot read it and tells you to upgrade, instead of applying half a file it does not understand.

### Merging several configuration files

Sometimes what you need is not in a single file: joining two kwirths into one (the marketplaces of one, the AI models of the other, the extensions of both), building a "reference" configuration out of several exports, or completing the current configuration with what a file brings. The **Portability** tab of **☰ → kwirth Settings** does that without editing JSON by hand.

![The Portability tab merging two files: the merge order, what is left to decide, and one difference decided and one pending](../../_media/guide/admin-kwirth-settings-portability.png)

1. **Add files** loads one or several files exported with *Kwirth export*. A file that is not a kwirth configuration, or is written in a format this kwirth cannot read, is rejected on the spot, with the reason, and never enters the list.
2. **Add this Kwirth** adds the current configuration of this kwirth as one more source. It is exactly its export, so the same rule holds: credentials only travel if you tick **Include credentials**, which starts unticked.
3. The merge is **automatic**. Every element — a marketplace, a package registry, an allowed address, a log level, an AI provider or model, a loose value such as the metrics interval, a whole extension — falls into one of three cases:

| Case | What happens |
|---|---|
| It is in **one** source only | It goes in as it is, without asking |
| It is in several and **identical** in all of them | It goes in once, without asking |
| It is in several and **differs** | It is a **difference**: you choose which source it comes from |

"Identical" means the whole content, field by field, not just the name: two marketplaces with the same id and a different URL are a difference. What goes in on its own is summarised above the differences table, by kind, so you know what the file will carry without opening it.

Kwirth's own part is merged **element by element**, because kwirth understands it: marketplaces and package registries by their id, allowed addresses and trusted proxies by their address, log levels by component, AI providers by name and AI models by id. An **extension** is different: its configuration is opaque — only the extension understands it — so it is taken **whole** from one source. When two sources carry it differently, the row says which part differs (its version, its marketplace, kwirth's part `coreConfig` or the extension's own `config`). Nothing is transformed, the same as on import.

The sources are listed in **merge order** (#1, #2…), which you change with the arrows; it is the order the elements of each list (marketplaces, models…) follow in the result. A box above the differences says in one sentence what is left to do. Each difference says **which field differs** and lists one option per source that carries it, showing only that field's value: you pick the one to apply. A row still undecided is marked in amber. Secret values are masked; the eye above the differences shows them.

A file exported **with** credentials and one exported **without** them (for instance this kwirth added with *Include credentials* unticked) are the same configuration: the export without credentials blanks the secrets, and a blanked secret is not taken as a difference — the merged file keeps the value of the source that carries it.

**Download merged file** stays disabled while any difference is pending: what differs is your decision, never an implicit order. The file it downloads is in the current format, says it is a merge and of which sources, and declares that it **carries credentials** if any source that contributed to it does.

An AI model points at its provider by name. If the result keeps a model whose provider no source carries, the tab warns you — it is not removed, because the provider may already exist where the file is going.

> Merging **applies nothing**: not even adding this kwirth as a source changes it. To use the result, import it with **☰ → Kwirth import**, with its preview — and remember that importing replaces (see *Importing REPLACES* above).

### The community marketplace, which you can remove

A fresh kwirth starts with **one marketplace already registered**: the community one, which publishes extensions written outside the kwirth project. It is in the **Marketplaces** tab from the first boot, switched on.

It is there as an *offer*, not as part of kwirth. It is an ordinary entry, so you can rename it, switch it off or **delete it** — and if you delete it, **it does not come back**: kwirth remembers that it already offered it and never offers it again, however many times the core restarts. Removing it is a decision, not something to repeat after every upgrade.

> The **public kwirth marketplace** is a different matter: it is built in, always consulted last, and does not appear in this list because it cannot be removed. What you see in the tab is only what can be changed.

### Adding your own marketplace

Kwirth installs extensions from the public marketplace. In the **Marketplaces** tab of the same dialog you can register **additional** ones — your organisation's own plugins, senders, themes and so on — without replacing the public one.

Two things are worth understanding before you configure it.

**A registered marketplace takes precedence over the public one.** Resolution happens per extension id: the first marketplace in the list that publishes an id serves it, and the public marketplace is always consulted last. This is what lets you publish your own plugin called `log` without clashing with the public one of the same name. The winner supplies its **whole version list** — versions are never mixed between marketplaces, so if your marketplace serves `log`, only your `log` versions are offered. Cards show a badge naming the marketplace an extension came from, which with shadowing is the only way to tell which `log` you are looking at.

**One URL is one manifest, and it may list several extension types.** Every entry declares its own type, so a single file can hold a plugin, two senders and a theme; each manager dialog picks out what belongs to it. You do not need one URL per type.

The manifest is a JSON array. Each entry carries the full tarball `url`, exactly as the public one does:

```json
[
  {
    "extensionType": "plugin",
    "id": "myplugin",
    "version": "1.0.0",
    "name": "My Plugin",
    "url": "https://my-registry.example.com/.../kwirth-plugin-myplugin-1.0.0.tgz",
    "description": "What it does",
    "icon": "Extension"
  }
]
```

![Marketplaces tab](../../_media/guide/admin-marketplaces.png)

Each row is one marketplace: a name of your choosing, the manifest URL, and whether it is consulted at all. The **⟳** button checks the manifest can actually be read, and **🗑** removes the row.

#### Credentials for the manifest

A marketplace protects one thing only: **reading the manifest file**. Tick *Manifest needs a token* and pick the header its host expects.

Downloading the packages is a **separate matter**, configured in the [Package registries](#package-registries) tab — because a marketplace only lists extensions, and each entry says which URL its tarball comes from. Those are usually two different servers: the public kwirth marketplace keeps its manifests on GitHub and its packages on npmjs.

A public manifest pointing at a private registry is a perfectly normal setup, and the one we recommend: the manifest holds only names, versions and URLs, nothing worth protecting.

The token is stored encrypted by kwirth, **outside** the settings themselves, and is used by the backend when it talks to your server.

When you reopen the dialog each secret comes back **already filled in**, masked, and the eye button next to it reveals what is actually stored — so you can check a password without retyping it, and correct a single character instead of pasting the whole token again. Reading them requires the `admin` scope, like the rest of the dialog.

> **Clearing the field deletes the stored secret.** Since the field always shows what is saved, an empty field means "no secret", not "leave it as it was". To keep a secret untouched, simply leave it alone.

> Kwirth reads manifests from the **backend**, not from your browser. A manifest reachable from the cluster works even if your own machine cannot see it, and no CORS configuration is needed on your server.

#### Hosting the manifest in a private repository

Three hosts are supported, each with its own URL shape and header. Pick the matching entry in the **Header** dropdown once you tick *Manifest needs a token*:

| Host | Header to pick | URL to register |
|---|---|---|
| GitLab | `PRIVATE-TOKEN` | Files API — `…/api/v4/projects/<path>/repository/files/<file>/raw?ref=<branch>` |
| GitHub | `Authorization: Bearer` | Contents API — `https://api.github.com/repos/<owner>/<repo>/contents/<path>?ref=<branch>` |
| Azure DevOps | `Authorization: Basic` | Items API — `…/_apis/git/repositories/<repo>/items?path=<path>&$format=text&api-version=7.0` |

In all three cases it is the **API** URL, never the one you copy from the browser's address bar. Each detail below matters; they were verified one by one, because every one of them fails in a way that points somewhere else.

##### GitLab

Register the **Files API** URL rather than the web URL:

```
https://<your-gitlab>/api/v4/projects/<group>%2F<project>/repository/files/manifest.json/raw?ref=main
```

The project path is URL-encoded, so `myorg/marketplace` becomes `myorg%2Fmarketplace`.

Then tick **Manifest needs a token**, leave the header as **PRIVATE-TOKEN**, and paste a **Project Access Token** created under *Settings → Access tokens* of that project. It needs **both**:

- the **`read_repository`** scope, and
- a role of **Reporter** or higher, in the *Select a role* dropdown.

> Three traps, all of which fail in ways that point somewhere else:
>
> **The role matters as much as the scope.** A token created as **Guest** — the default in that dropdown — cannot read repository files no matter which scopes it carries: every `/repository/` call answers **403** while the project itself reads fine. If the token looks correctly scoped and is still rejected, this is almost certainly why.
>
> **`read_api` is not the scope you want.** It grants project metadata but not file contents; the Files API lives under `/repository/`, which needs `read_repository`.
>
> **Use the API URL, not the repository's web URL.** GitLab ignores the `PRIVATE-TOKEN` header on its web raw path (`/-/raw/…`) and answers with the sign-in page — and with **HTTP 200**, so it looks like it worked until you notice the body is HTML rather than your manifest. Kwirth detects this case and says so.
>
> A **deploy token** does not work at all here: those cover `git clone` and the package registries, not the REST API.

##### GitHub

Register the **Contents API** URL, and pick **Authorization: Bearer** as the header:

```
https://api.github.com/repos/<owner>/<repo>/contents/manifest.json?ref=main
```

The token is a **fine-grained personal access token** with *Contents: Read-only* on that repository, or a classic token with the `repo` scope. For GitHub Enterprise Server the host is `https://<your-github>/api/v3/repos/…` instead.

> **Why the browser URL does not work here.** `github.com/<owner>/<repo>/blob/…` returns an HTML page. And `raw.githubusercontent.com` serves the file plainly, but ignores the token, so it only works for a **public** repo — which rather defeats the purpose.
>
> **kwirth asks for the raw media type for you.** Left to itself, the Contents API answers with a JSON envelope carrying the file **base64-encoded**, which would be rejected as "not a list of extensions". Kwirth always sends `Accept: application/vnd.github.raw` with a wildcard fallback, so this needs no configuration — and does not disturb the other hosts.

##### Azure DevOps

Register the **Items API** URL, and pick **Authorization: Basic** as the header:

```
https://dev.azure.com/<org>/<project>/_apis/git/repositories/<repo>/items?path=/manifest.json&$format=text&api-version=7.0
```

The token is a **Personal Access Token** with *Code: Read*. Azure DevOps expects the PAT as the **password** of an HTTP Basic pair and ignores the user part, so leave **Manifest user** empty — it is there for other hosts that do use Basic with a real username.

> `$format=text` is what makes it return the file itself; without it you get a JSON envelope, the same trap as GitHub.
>
> ⚠️ The Basic header is built exactly as Azure DevOps documents it and is covered by tests, but unlike the other two this path **has not been validated against a live Azure DevOps server**. If your manifest is rejected there, please report it.

##### Checking it worked

Use the **refresh** button on the row: it reports how many entries the manifest holds and which extension types it declares, and says specifically whether the token was rejected rather than just failing. Note that it exercises the *manifest* credentials only — the package ones come into play at install time, so a wrong registry password will not surface until somebody installs something.

### Package registries

A marketplace tells kwirth **what exists**; it does not host the packages. Each manifest entry carries the full tarball URL, and that URL can point anywhere — the public kwirth marketplace itself keeps its manifests on GitHub and its packages on npmjs.

So when a package lives behind a private registry, its credentials go in the **Package registries** tab, not on the marketplace row. Kwirth picks them by **matching the tarball URL** against the registries you declare here.

![Package registries tab](../../_media/guide/admin-package-registries.png)

Each row is one registry:

| Field | What it means |
|---|---|
| **Name** | Yours, to recognise the row |
| **Base URL** | A **prefix**, not just a host. Every download whose URL starts with it uses this row's credentials |
| **Enabled** | Unticked, the row stops injecting anything — useful to test whether a registry is really needed |
| **Needs credentials** | Off for a public registry: those download anonymously |

Because the URL is matched as a **prefix**, one server can hold several repositories with different access: `https://nexus.example.com/repository/private` can require a token while the rest of the server does not. **When several rows match, the longest one wins**, so a specific rule beats a general one.

#### Which authentication to pick

| Auth | Header sent | When |
|---|---|---|
| **Token (Bearer)** | `Authorization: Bearer <token>` | npm-style registries that issue *user tokens* — the default |
| **User and password (Basic)** | `Authorization: Basic <user:password>` | Registries that authenticate the account directly |

> **The two are not interchangeable, even when the token looks like an encoded credential.** Verified against a Sonatype Nexus: the same npm user token answers **200** as Bearer and **401** as Basic. If a download fails with 401 while the credentials are right, this is the first thing to check.
>
> The `User` field is disabled in Bearer mode, because the token carries the identity by itself.

The secret is stored encrypted by kwirth, outside the settings, exactly like the manifest token — and comes back pre-filled and masked, with an eye to reveal it. Clearing the field deletes it.

> **Credentials never follow a redirect to another host.** Registries commonly answer a download with a redirect to object storage bearing a pre-signed URL; forwarding the `Authorization` header there would hand your credential to a third party, and those endpoints usually reject the double authentication anyway.

> **The credential has to keep working after the install.** kwirth keeps installed extensions in its own storage, but not everything ends up there: an artefact too large for it is fetched from its registry again when needed, and a documentation extension is unpacked to a local directory rather than stored, so it is downloaded again whenever that directory is not there. In Kubernetes that is **every restart**, because a new pod starts with an empty filesystem. So a registry password that is rotated, revoked or left to expire does not fail on the next install: it fails on the next **restart**, and the affected extension comes up missing. The kwirth log names it, with the URL and the HTTP status.

### Login access

The **Login access** tab restricts **where kwirth can be logged into from**: a list of IP addresses and networks (CIDR), IPv4 or IPv6. A login from anywhere else is refused before the password is even looked at.

![The Login access tab of the kwirth settings dialog](../../_media/guide/admin-kwirth-settings-login-access.png)

It covers **every way in that hands out an access key**: the user and password login, the password change, the identity provider sign-in (both when it starts and when it comes back) and the access requests (signup). It does **not** cover what is already in: sessions that are open keep working, and so do the API keys you issued to external tools — those are controlled from [API management](05-api-management).

| Part of the tab | What it does |
|---|---|
| **Restrict login to the allowed addresses** | The switch. **Off on a new installation**: until somebody turns it on, anybody may try to log in, as always |
| **How Kwirth sees you** | The address kwirth resolved for **you**, right now, the address of the connection, and what happened to the `X-Forwarded-For` header. Look here before saving anything |
| **Trust my proxy** | Enabled only when your request came through a proxy whose `X-Forwarded-For` is being ignored. It adds that proxy's network to the trusted proxies (a `/16` for IPv4, a `/64` for IPv6), with the comment *proxy I'm coming through* — narrow it down if you want |
| **Add my IP** | Adds the address shown under *How Kwirth sees you* to the allowed list. Enabled only when that address is really yours: a direct connection, or one through a proxy you already trust. When your proxy's `X-Forwarded-For` is being ignored, the address shown is the proxy's — allowing it would let in everybody behind it — so the button stays disabled and **Trust my proxy** is the one to press first |
| **Add localhost** | Adds `127.0.0.1` **and** `::1`, commented *localhost IPv4* and *localhost IPv6*. `localhost` can resolve to either, and which one your browser uses is not something you can tell by looking |
| **Allowed addresses** | Where a login may come from: `10.0.0.0/8`, `192.168.1.20`, `2001:db8::/32`… |
| **Trusted proxies** | The ingress or load balancers whose `X-Forwarded-For` kwirth believes. See below |

Every entry of both lists has two fields: the **address** (an IP or a CIDR) and a **comment**, free text that says what the entry is — *Office network*, *Julio's laptop*, *Ingress controller pods*. The comment is only for whoever reads the list later; kwirth never checks it. A row whose address is left blank is dropped when you save, comment and all, and an address that appears twice keeps its first row.

Nothing changes until you press **OK**, and kwirth refuses to save two things:

- **A list that leaves you out.** If the address shown under *How Kwirth sees you* is not in the allowed list, saving would lock you out on your next login, so kwirth says so and keeps the dialog open for you to fix it. The check uses the trusted proxies **you are saving**, not the ones stored.
- **The switch on with an empty list.** It would restrict nothing.

Importing a configuration from another kwirth goes through the same checks: a bundle carrying a list that leaves out whoever imports it is refused.

#### Trusted proxies: how kwirth knows who you are

Behind an ingress, the connection kwirth receives does not come from your browser: it comes from the ingress controller. Your real address travels in the `X-Forwarded-For` header, which the ingress adds. The catch is that **anybody can write that header**, so kwirth only believes it when the connection comes from a proxy you trust:

- With **no trusted proxies**, `X-Forwarded-For` is ignored and everybody is seen with the address of the connection — behind an ingress, the ingress's own.
- With the ingress's network trusted, kwirth reads the header **from the right**, skipping trusted hops: your address is the first one that is not a trusted proxy. Whatever a client writes further left is never read, so it cannot pretend to be somebody else.

```
browser 203.0.113.9 ──► ingress-nginx (pod 10.42.1.7) ──► kwirth
                         X-Forwarded-For: 203.0.113.9
```

Here the trusted proxy is the **pod network of the cluster** — `10.42.0.0/16` on k3s/k3d, `10.244.0.0/16` on kubeadm with flannel, whatever your CNI uses — not the address of the ingress pod, which changes every time it restarts. *How Kwirth sees you* tells you when one is missing: *X-Forwarded-For: ignored (not from a trusted proxy)*, and **Trust my proxy** fills it in.

> Trusting the whole pod network means that any pod in the cluster that talks to kwirth's Service directly could forge the header. That is usually acceptable; if it is not for you, a `NetworkPolicy` that only lets the ingress namespace reach kwirth closes it.

> ⚠️ **This is not only about the filter.** The address kwirth resolves is also the one the login's brute-force protection counts by (address + user), and the one recorded with each access key. Without trusted proxies, behind an ingress everybody shares one address, so somebody failing five times with a user blocks that user's login for fifteen minutes **for everybody**. Configure the trusted proxies even if you never turn the filter on.

If there is a **cloud load balancer in front of the ingress**, the ingress itself may be seeing the balancer instead of the browser — and what the ingress does not know, kwirth cannot know either. That is fixed on the ingress, in one of three ways:

| Setup | What to set on ingress-nginx |
|---|---|
| The balancer passes the client address through | `externalTrafficPolicy: Local` on the ingress-nginx `Service` |
| The balancer speaks PROXY protocol | `use-proxy-protocol: "true"` in the ingress-nginx ConfigMap, and PROXY protocol enabled on the balancer |
| The balancer adds `X-Forwarded-For` | `use-forwarded-headers: "true"` and `proxy-real-ip-cidr: <the balancer's network>` in the ingress-nginx ConfigMap |

#### If you lock yourself out

The usual way to get there is your own address changing after you saved the list — a new VPN, a dynamic IP. The way back is to switch the filter off **in the storage**, without the UI. kwirth reads the setting on **every** login attempt, so it takes effect at once, with no restart.

In Kubernetes the settings live in the `kwirth.settings` ConfigMap, in kwirth's namespace:

```bash
kubectl edit configmap kwirth.settings -n <kwirth-namespace>
```

The value is one line of JSON under `data.data`. Inside `"loginIpFilter"`, change `"enabled":true` to `"enabled":false` and save. On Docker or on a bare host, edit the `kwirth.settings` file in kwirth's store the same way.

> If kwirth cannot **read** that ConfigMap (the API server failing, not the ConfigMap missing), the login answers *503* rather than letting people in: an unreadable filter is not an empty one.

On the desktop app, `localhost` is always allowed: the person in front of the screen is the local user.

#### What the person logging in sees

A refused login says **"Login is not allowed from your IP address."** — on the password form, on the password change, and when coming back from an identity provider. A refused access request says the same.

## What to configure next

With the admin account secured and the master key set, continue with:

1. [User management](03-user-management) — create accounts for your team.
2. [Security & permissions](04-security-and-permissions) — understand scopes and what each user can do.
3. [API management](05-api-management) — issue keys for external tools and cross-cluster access.
4. [Cluster management](06-cluster-management) — add more clusters.
5. [Identity Provider integration](07-idp-integration) — enable SSO.
6. [Extending kwirth](08-extending-kwirth) — install the channels and other extensions you need.

Next: [User management →](03-user-management)
