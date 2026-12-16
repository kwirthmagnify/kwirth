# 🩺 Status (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-status`<br>
> **Requires:** the [XYFlow DCE](/0.6.31/guide/extensions/dces/xyflow)

## Overview

**Status** looks inside **kwirth itself**, not your cluster: what is installed, how each piece is doing **and why**, who consumes what, how much the process is using, and kwirth's own log.

![Status, the Home tab](../../../_media/ch-images/status-home.png)

It is for whoever **operates** a kwirth. When an extension does not work, the symptom rarely looks like the cause: a provider nobody asked for is simply absent, and an extension waiting for a restart answers `404` on its own routes. Here both say so.

## When to use it

- **Something you installed does nothing** — see its state and the reason.
- **Before blaming the cluster** — check whether the problem is kwirth or what it is looking at.
- **Kwirth restarted by itself** — read the log of the container that died.
- **Deciding what to uninstall** — see which extensions nobody uses.
- **An extension with a database is slow** — see how busy the PostgreSQL server and its connections are.

## Getting started

1. Choose **Cluster**, set **View** to `cluster`, pick the **status** channel and click **ADD**.
2. Open the tab's **⚙️ → Start**. There is nothing to configure.

It opens on **Home**, with one card per tab. Click a card to go to its tab.

## The tabs

| Tab | The question it answers |
|---|---|
| **Home** | How is everything, at a glance? |
| **Providers** | Which sources of data are working, and who consumes them? |
| **Graph** | Who feeds whom? |
| **Performance** | How much memory and CPU is kwirth using? |
| **Plugins** | Which plugins run here, and is anybody using them? |
| **Extensions** | How are the senders and webhooks? |
| **Routes** | Which HTTP routes does kwirth publish, and do any collide? |
| **DCE** | Did each DCE load, and who needs it? |
| **SQL** | How full and how busy is the PostgreSQL server? |
| **Log** | What is kwirth writing in its log? |
| **Previous log** | Why did it restart last time? |

## Reading the states

| State | What it means | What to do |
|---|---|---|
| **Active** | running, and something consumes it | nothing |
| **Idle** | running, and nobody consumes it | decide whether you still need it |
| **Running** | running; it does not say how many consumers it has | nothing |
| **Not started** | installed, but nothing asked for it | read the **Why** column |
| **Needs restart** | running, but part of it only works after a restart | restart kwirth |
| **Failed** | it tried to start and could not | the **Why** column has the error |

**A dash is not a zero.** A **—** means the component does not report that figure. A **0** means nobody uses it. Do not uninstall something because of a dash.

## Refreshing

What you see is a **snapshot**, with its time under the header. It starts in **Manual**: press refresh for another, or choose every 5, 15 or 30 seconds, or every minute. Figures *per second* compare two snapshots, so they need at least two.

With the tab closed, Status does nothing at all: no timers and no collection.

## Permissions

- It needs the **`cluster`** scope: it lists everything installed on the server.
- The **Log** and **Previous log** tabs also need **`admin`**, because the log carries kwirth's internals.

## What it is not

- **Not a monitoring tool**: no history and no alerts, only *now*.
- **Not a debugger**: it never shows the content of events or messages. For that, use [Provider Debug](provider-debug).

Every column, figure and corner case is in the [Status channel reference](/0.6.31/channels/status).

---

← Back to [Plugins (channels)](index)
