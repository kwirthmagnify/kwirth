# 🪟 Remote (plugin)

> **Type:** Plugin (channel)<br>
> **Package:** `@kwirthmagnify/kwirth-plugin-remote`<br>
> **Needs:** kwirth 0.6.150 or later on **your** side. Nothing on the other side.

## Overview

**Remote** opens the **whole of another kwirth inside a tab of yours**: its menu, its managers, its users and API
keys, its channels. You choose the cluster in the resource selector, as for any channel, and the tab is that
cluster's kwirth.

![A remote tab: the kwirth of 'lab' inside a tab of one's own](../../../_media/guide/channel-remote.png)

## When to use it

Adding a cluster to your [cluster list](../../admin/06-cluster-management) lets you open **channels** on it: its logs,
its metrics, Magnify. What it does not give you is **its administration**. The menu of your kwirth is always your
kwirth's: *Manage extensions* installs plugins in yours, *User security* edits your users.

| You want to… | Use |
|---|---|
| Watch or operate another cluster next to yours | Its channels, directly: choose the cluster and the channel |
| Install an extension in the other kwirth, or manage its users, its keys or its settings | **Remote** |
| Work on that cluster for a while, with everything in one place | **Remote** |

## Opening one

1. In the resource selector, choose the **Cluster** and the channel **remote**. There is nothing else to choose: the
   view becomes *none* by itself.
2. Press **ADD**. The tab opens and connects; there is no *Start* to press.

Open as many as you like, **one tab per cluster**. They all stay alive while you look at another tab, with everything
you have open inside them.

Inside, it works like any kwirth. Its resource selector is that of the other kwirth, and the channels you open there
run against its cluster, in tabs of its own.

| In the tab's bar | |
|---|---|
| **The cluster's name** | The name of the entry in your cluster list. The kwirth inside has a stripe with the same colour as the cluster's dot in your tabs, so it cannot be mistaken for yours |
| **State** | *Connecting*, *Connected*, *No connection* or *Access refused*, with the reason beside it |
| **Reconnect** | Loads it again from scratch. What was open inside is closed |

After a cut it recovers by itself, and what you had open inside is still there. *Reconnect* is for when you want to
start again.

## What you can do there

**What the entry's credential allows**, and it is the other kwirth that decides. With an API key with the `admin` scope
you administer it; with a narrower one, its administration options do not appear.

The connection is the one the entry has. If it goes through a [router](../routers/index) such as Bridge, **everything**
goes through it: your browser never talks to the other kwirth directly.

If the entry uses a [login](../../admin/06-cluster-management#signing-in-to-a-cluster) and there is no session, or it has
expired, kwirth asks for the user and password when you open the tab or press *Reconnect*.

## What is different inside

These options need a user of that kwirth or the window itself, and the tab has neither. They are shown **disabled**:

| Option | Why |
|---|---|
| *Workspaces*, *User settings* | They are saved for a user, and the tab works with the entry's credential |
| *Manage cluster list* | Your list is the one in your own kwirth |
| *Exit Kwirth* | Close the tab instead |
| *Pop out*, in the tab's menu | Not available for a remote kwirth |

The light or dark mode follows your kwirth's.

**remote** is disabled for your own cluster, and inside another remote tab.

## Security

The kwirth inside runs **isolated from yours**. The other kwirth's extensions run their code in your browser, and from
the tab they can reach neither your session, nor your API keys, nor what your kwirth keeps in the browser. The entry's
key is handed to the tab directly and never appears in an address.

## If something goes wrong

| What you see | What it means |
|---|---|
| *remote* is disabled: *this is your own Kwirth* | You have chosen your own cluster. Choose another one |
| **Access refused** | The entry's key has expired or has been deleted there, or the session has ended. Replace the key in *Manage cluster list*, or press *Reconnect* to sign in |
| **No connection** · *Its Kwirth does not answer* | The other kwirth is stopped, or the network or the router does not reach it. It is tried again every 15 seconds |
| Something inside fails although it says *Connected* | The tab uses **your** version of the kwirth application against **its** server. If one is much older than the other, update it |
