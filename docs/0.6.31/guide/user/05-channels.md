# 5. Working with channels

A **channel** is what actually brings data to your screen — logs, metrics, alerts, operations, and so on. In this chapter you learn the **lifecycle every channel shares**: open it, configure it, start it, read it, and stop it. Once you know this pattern, every channel feels the same.

## The channel lifecycle

```
Select resources + Channel  →  ADD  →  tab created (stopped)
        →  ▶ Start  →  configure  →  streaming  →  ⏸ Pause / ⏹ Stop
```

### 1. Open the channel

Fill the [resource selector](04-selecting-resources) and press **ADD**. Kwirth creates a **new tab** named after your selection (for example `kube-system-1`). The tab appears **next to the Home tab** but it is **not streaming yet** — it starts in a stopped state.

Each tab shows two things: an **icon** telling you which channel it is, and a **gear** (⚙) that opens the tab's controls.

### 2. Start, pause and stop

Click the **gear** on the tab to open the **Tab menu**:

![Tab menu with Start, Pause and Stop](../../_media/guide/channel-tab-menu.png)

| Action | What it does |
|---|---|
| **▶ Start** | Begins the channel. The first time, it opens the channel's configuration (see next step). |
| **⏸ Pause** | Temporarily stops updating the view without tearing down the stream. |
| **⏹ Stop** | Stops the channel completely. |

### 3. Configure the channel

The first time you **Start** a channel, kwirth shows its **configuration dialog**. Each channel has its own options; the **Log** channel, for instance, looks like this:

![Configure log stream dialog](../../_media/guide/channel-log-setup.png)

For the Log channel you can set, among others:

- **Max messages** — how many lines to keep in the buffer (e.g. `5000`).
- **Show names** — prefix each line with its pod/container name.
- **Get messages from now on** — only stream new lines from this moment.
- **Get messages from container start time** — pull the log history from a given time (turn this on to see *existing* logs, not just new ones).
- **Get messages of previous container** — include logs from the container's previous run (useful after a crash/restart).
- **Add timestamp to messages** — prefix each line with its timestamp.
- **Follow new messages** — auto-scroll as new lines arrive.
- **Set as default** — remember these options for next time.

Set what you need and click **OK**. (Use **CANCEL** to keep the tab stopped.)

> **Tip:** to inspect what *already* happened — not just what happens next — enable **Get messages from container start time**. To watch a live tail, leave **Follow new messages** on.

### 4. Read the running channel

Once started, the channel streams into the tab. The Log channel shows a live, colour-coded stream with a summary bar and a filter box:

![Running log channel](../../_media/guide/channel-log-running.png)

Common elements you will recognise across channels:

- **Counters** — at a glance totals such as **Lines**, **Warning** and **Error**.
- **Filter box** — narrow what you see; the **`.*`** and **`Aa`** buttons toggle **regular expression** and **case-sensitive** matching.
- **Timestamps and source names** — so you know *when* and *where* each line came from.

### 5. Stop when you are done

Open the gear again and choose **⏹ Stop**, or simply close the tab. Stopping a channel frees the underlying stream on the server.

## A tab in a window of its own

Any tab can leave kwirth's window and go to **a browser window of its own** — to put the log of one cluster on your
second monitor while you work with Magnify on another, or to watch several clusters at once, each in its window.

Open the tab's **gear** → **Tab** → **Pop out**. The new window shows **only the channel**, with a slim bar on top:
the tab's name, its **cluster** (with the cluster's colour, so windows of different clusters are easy to tell apart)
and **POP IN**.

![A Magnify tab in a window of its own](../../_media/guide/tab-popout-window.png)

It is **the same tab, alive**: nothing reconnects, the log keeps what it had already received, and a channel you start
there runs there. Meanwhile the tab stays in kwirth's row of tabs, marked with ↗; its place says it is in its own
window, with **SHOW WINDOW** (bring that window to the front — choosing the tab does the same) and **BRING IT BACK**.

![The main window while the tab is out](../../_media/guide/tab-popout-main.png)

**Bringing it back.** **POP IN** in the window, **BRING IT BACK** in kwirth, or just **closing the window**: the tab
returns to its place, as it was. A channel that runs **other channels inside** — Magnify, with its log, shell or file
windows — comes back **restarted**: what it opened inside while it was out belonged to that window and closed with it.

Good to know:

- The window **follows kwirth's light/dark mode**.
- Closing or reloading **kwirth** closes the tabs' windows too; when you come back, the tabs are inside, as always.
- Whether a tab was out is **not saved** in a workspace: browsers only open a window when you click.
- **Not available in the desktop app**: there, *Pop out* is disabled.
- If nothing opens, your browser is blocking pop-ups for kwirth: allow them and try again.

---

## The channel catalog

These are the channels you may find in the **Channel** dropdown. Which ones appear depends on your [selection](04-selecting-resources) and your permissions. Each has a **full manual** (user + admin) in [Part III](../extensions/index).

| Channel | What it gives you | Manual |
|---|---|---|
| **Log** | Real-time log streaming from containers, pods or whole namespaces. | [Log](../extensions/plugins/log) |
| **Metrics** | Live CPU / memory / network / I/O metrics for your selection. | [Metrics](../extensions/plugins/metrics) |
| **Alert** | Alerts triggered when log lines match patterns you define. | [Alert](../extensions/plugins/alert) |
| **Ops** | Day-to-day operations: shell, restart, inspect resources. | [Ops](../extensions/plugins/ops) |
| **Fileman** | Browse container filesystems and volumes from one place. | [Fileman](../extensions/plugins/fileman) |
| **Trivy** | Security / vulnerability findings from the Trivy scanner. | [Trivy](../extensions/plugins/trivy) |
| **Magnify** | Full cluster management (Lens/K9s-style). | [Magnify](../extensions/plugins/magnify) |
| **Remote** | The whole of another kwirth in a tab of yours: its menu, its managers and its channels. | [Remote](../extensions/plugins/remote) |
| **Traces** | Live OpenTelemetry traces of your applications, with the span waterfall of each request. | [Traces](../extensions/plugins/traces) |
| **Topology** | Interactive 3D visualization of cluster resources. | [Topology](../extensions/plugins/topology) |
| **Censor** | LLM-assisted noise filtering for logs. | [Censor](../extensions/plugins/censor) |
| **Pinocchio** | AI/LLM features on top of your observability data. | [Pinocchio](../extensions/plugins/pinocchio) |

> The catalog above lists the channels most users work with. Depending on your installation you may also see **mIRC**, **News** and **Echo** — all documented in [Part III](../extensions/index). Some deployments add **commercial** channels (e.g. **Defender**, **Montag**); those are covered separately, not in this open-source guide.

---

## Worked example — read a namespace's logs from the beginning

1. **Cluster** `inCluster` · **View** `namespace` · **Namespace** `kube-system` · **Channel** `log` · **ADD**.
2. Click the tab's **gear** → **Start**.
3. In *Configure log stream*, turn on **Get messages from container start time**, keep **Follow new messages** on, click **OK**.
4. Watch the lines stream in; type `error` in the **Filter** box and enable **`.*`** to see only error-like lines.
5. When finished, gear → **Stop**.

Next: [Workspaces →](06-workspaces)
