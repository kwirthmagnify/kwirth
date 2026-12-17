# Remote

A channel for **[Kwirth](https://kwirthmagnify.dev)** that opens **the whole of another Kwirth inside a tab of
yours**: its menu, its managers, its users and API keys, its channels.

> **Kwirth** is an open-source Kubernetes observability and operations tool: logs, metrics, events and more,
> in real time, extended with plugins like this one.
> Website: **https://kwirthmagnify.dev** · Source: **https://github.com/kwirthmagnify/kwirth**

## What it is for

Adding a cluster to your cluster list lets you open **channels** on it. What it does not give you is **its
administration**: the menu of your Kwirth is always your Kwirth's. With this channel you install an extension in the
other Kwirth, manage its users or change its settings without leaving yours.

- **One tab per cluster**, as many as you like, alive while you look at another tab.
- **The connection the entry already has**, direct or through a router (Bridge and the like). Through a router, your
  browser never talks to the other Kwirth directly.
- **What the entry's credential allows**: the other Kwirth decides.

## Installing it

From Kwirth: **☰ → Manage extensions → Plugins**, find **Remote** in the marketplace and install it. It needs
Kwirth **0.6.152** or later on your side (Remote 0.1.0 and 0.1.1 need the pre-release cores that served `?remote=1`). Nothing has to be installed in the other one.

Then choose a cluster in the resource selector, choose the channel **remote** and press **ADD**.

## Isolated from your Kwirth

The front inside the tab runs in an `iframe` sandboxed without `allow-same-origin`. The other Kwirth's extensions run
their code there, and reach neither your session, nor your API keys, nor what your Kwirth keeps in the browser. The
credential is handed over with a message, and never appears in an address.

Inside, *Workspaces*, *User settings*, *Manage cluster list* and *Pop out* are disabled: they need a user of that
Kwirth, or the window itself. *Exit Kwirth* closes the tab.

## Development

```
npm install
npm run build        # one-shot build into dist/
npm run watch        # dev mode
```

The front is the channel's bar, its start dialog and the `iframe`, which loads Kwirth's own front embedded
(`?embedded=1`). The plugin hands that front the cluster's url and the credential: the cluster entry's, or the key of a
sign-in made in the start dialog. The back does nothing: it is there so that Kwirth announces the channel.

The end-to-end tests are in the core, `front/e2e/tests/remote.spec.ts`, and need two Kwirths.

## License

Same as Kwirth — see https://github.com/kwirthmagnify/kwirth.
