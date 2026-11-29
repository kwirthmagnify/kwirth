/*
    The URL of an extension's front.js (plugins, themes, homepages, DCEs).

    With the installed version, `?v=<version>`: the back end serves that URL as immutable, so from the second
    login on the browser takes it from its own cache instead of downloading every bundle again. A new version
    is a new URL, so an update is downloaded without anybody clearing anything.

    Without a version (loading one hot right after installing it, when only its id is at hand), `?t=<now>`:
    a fresh download, as always. An extension of kwirth-dev.json is never cached whatever the URL says: the
    back end answers it with no-store, so every build is seen.

    Pure, without imports, so the front's unit tests can run it.
*/

export const frontScriptUrl = (path: string, version?: string): string =>
    version ? `${path}?v=${encodeURIComponent(version)}` : `${path}?t=${Date.now()}`
