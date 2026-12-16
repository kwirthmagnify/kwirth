/*
    A localStorage for a front that has none.

    The front opened inside a 'remote' tab runs in an iframe sandboxed without 'allow-same-origin' (plan:
    plans/remote), so that the remote Kwirth's extensions cannot reach this Kwirth's data. There the browser
    THROWS on reading window.localStorage, and the core and the extensions read it freely. Here they get one kept
    in memory: it lasts what the tab lasts, and nothing of it is shared with anybody.

    Imported FIRST by index.tsx, for its side effect: before any module that may read it.
*/

/** A Storage kept in memory. Only its methods and 'length': keys are not readable as properties. */
export const createMemoryStorage = (): Storage => {
    const data = new Map<string, string>()
    return {
        getItem: (key: string) => data.get(String(key)) ?? null,
        setItem: (key: string, value: string) => { data.set(String(key), String(value)) },
        removeItem: (key: string) => { data.delete(String(key)) },
        clear: () => data.clear(),
        key: (index: number) => [...data.keys()][index] ?? null,
        get length() { return data.size }
    }
}

const isBlocked = (name: 'localStorage' | 'sessionStorage'): boolean => {
    try { return !window[name] }
    catch { return true }
}

if (typeof window !== 'undefined') {
    for (const name of ['localStorage', 'sessionStorage'] as const) {
        if (isBlocked(name)) Object.defineProperty(window, name, { configurable: true, value: createMemoryStorage() })
    }
}
