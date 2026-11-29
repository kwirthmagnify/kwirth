import { useEffect, useMemo, useState } from 'react'
import { Box, Button, CssBaseline, PaletteMode, Stack, ThemeProvider, Typography } from '@mui/material'
import { createChannelInstance } from '@kwirthmagnify/kwirth-common-front'
import { IChannelObject, TChannelConstructor } from '../../channels/IChannel'
import { TabContent } from '../home/TabContent'
import { ensureDcesLoaded } from '../../tools/DceLoader'
import { frontScriptUrl } from '../../tools/frontScriptUrl'
import { buildKwirthTheme } from '../../tools/kwirthTheme'
import { clusterColor } from '../../tools/clusterColor'
import { addGetAuthorization } from '../../tools/AuthorizationManagement'
import { IPopoutBridge } from '../../tools/Popout'

/*
    A tab in a window of its own (plan: plans/completed/tab-popout). This is Kwirth's own front opened with `?popout=<id>`.

    The plugin's front.js is loaded HERE, so everything the plugin does with `window` and `document` —its size, its
    keyboard, its styles, MUI's dialogs and menus— is this window's. What it paints is the LIVE channelObject of the
    main window (D1), reached through window.opener: the main window keeps the WebSocket, processes the messages and
    tells this window to repaint.

    A channel that embeds others (frontChannels, D10) gets this window's constructors, so the channels it opens inside
    run here too.
*/

// Loads a script into THIS window. Resolves false when it could not be downloaded.
const loadScript = (src: string): Promise<boolean> => new Promise(resolve => {
    const script = document.createElement('script')
    script.src = src
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.head.appendChild(script)
})

// The bridge the main window left for this window; undefined when there is no main window any more
const findBridge = (): IPopoutBridge | undefined => {
    const id = new URLSearchParams(window.location.search).get('popout')
    if (!id) return undefined
    try {
        return (window.opener as Window | null)?.__kwirth_popouts__?.[id]
    }
    catch {
        return undefined
    }
}

const PopoutApp: React.FC = () => {
    const bridge = useMemo(findBridge, [])
    const [loaded, setLoaded] = useState(false)
    const [error, setError] = useState(bridge ? '' : 'This window lost its tab: open it again from Kwirth.')
    const [, setRepaints] = useState(0)
    const [frontChannels, setFrontChannels] = useState<Map<string, TChannelConstructor>>(new Map())
    // the main window's mode, and it follows it: a change there writes localStorage, and the browser tells this window
    const readMode = (): PaletteMode => (localStorage.getItem('kwirth.mode') as PaletteMode) || 'light'
    const [mode, setMode] = useState<PaletteMode>(readMode)
    useEffect(() => {
        const onStorage = () => setMode(readMode())
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
    }, [])

    useEffect(() => {
        if (!bridge) return
        document.title = `${bridge.tabName} · ${bridge.clusterName}`
        bridge.onRefresh(() => setRepaints(n => n + 1))

        void (async () => {
            await ensureDcesLoaded(bridge.backendUrl, bridge.accessString)
            if (bridge.themeId) await loadScript(frontScriptUrl(`${bridge.backendUrl}/core/themes/${bridge.themeId}/front`))
            // A channel that embeds others needs every plugin here; any other, only its own
            let plugins: { id: string, version?: string }[] = [{ id: bridge.channelId, version: bridge.channelVersion }]
            if (bridge.usesFrontChannels) {
                try {
                    const response = await fetch(`${bridge.backendUrl}/core/plugins`, addGetAuthorization(bridge.accessString))
                    if (response.ok) plugins = await response.json() as { id: string, version?: string }[]
                }
                catch { /* only its own, then */ }
            }
            await Promise.all(plugins.map(p => loadScript(frontScriptUrl(`${bridge.backendUrl}/core/plugins/${p.id}/front`, p.version))))
            if (!window.__kwirth_plugins__?.[bridge.channelId]) {
                setError(`The '${bridge.channelId}' channel could not be loaded in this window.`)
                return
            }
            setFrontChannels(new Map(Object.entries(window.__kwirth_plugins__) as [string, TChannelConstructor][]))
            setLoaded(true)
        })()

        // D6: closing this window brings the tab back
        const onPageHide = () => bridge.popIn()
        window.addEventListener('pagehide', onPageHide)
        // D7: the tab lives in the main window; without it this window has nothing to show
        const watch = window.setInterval(() => { if (!window.opener || (window.opener as Window).closed) window.close() }, 1000)
        return () => {
            window.removeEventListener('pagehide', onPageHide)
            window.clearInterval(watch)
        }
    }, [bridge])

    // The component that paints is THIS window's (its code runs here); the data it paints is the main window's
    const channel = useMemo(() => loaded && bridge ? createChannelInstance(window.__kwirth_plugins__[bridge.channelId]) ?? undefined : undefined, [loaded, bridge])

    /*
        The live channelObject, seen through a Proxy: everything is read from it and written to it, except what is
        this window's own — the constructors of a channel that embeds others (D10), and full screen, which belongs to
        the main window's layout and has no meaning here.
    */
    const channelObject = useMemo((): IChannelObject | undefined => {
        if (!bridge) return undefined
        const own: Record<string, unknown> = { isFullscreen: false, enterFullscreen: undefined, exitFullscreen: undefined }
        if (bridge.usesFrontChannels) own.frontChannels = frontChannels
        return new Proxy(bridge.channelObject, {
            // the target as receiver: a getter of the live object must see the live object, not the Proxy
            get: (target, prop) => typeof prop === 'string' && prop in own ? own[prop] : Reflect.get(target, prop, target),
            set: (target, prop, value) => Reflect.set(target, prop, value)
        })
    }, [bridge, frontChannels])

    const theme = useMemo(() => buildKwirthTheme(mode, loaded ? bridge?.themeId : undefined), [mode, loaded, bridge])
    const colors = clusterColor(bridge?.clusterName ?? '', mode)

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh', minHeight: 0 }}>
                {/* D2: the channel's content and a minimal bar — which tab, which cluster, and the way back */}
                <Stack direction='row' spacing={1.5} sx={{ alignItems: 'center', px: 2, height: 40, flexShrink: 0, borderBottom: 1, borderColor: 'divider', borderLeft: `6px solid ${colors.dot}` }}>
                    <Typography sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{bridge?.tabName ?? ''}</Typography>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: colors.dot, flexShrink: 0 }} />
                    <Typography variant='body2' sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{bridge?.clusterName ?? ''}</Typography>
                    <Box sx={{ flexGrow: 1 }} />
                    <Button size='small' variant='outlined' disabled={!bridge} onClick={() => bridge?.popIn()} data-testid='popout-popin'>Pop in</Button>
                </Stack>
                <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
                    { error !== ''
                        ? <Typography sx={{ m: 2 }} color='error' data-testid='popout-error'>{error}</Typography>
                        : <TabContent channel={channel} channelObject={channelObject} /> }
                </Box>
            </Box>
        </ThemeProvider>
    )
}

export { PopoutApp }
