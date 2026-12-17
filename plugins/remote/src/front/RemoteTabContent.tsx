import React, { useEffect, useRef, useState } from 'react'
import { ChannelAppBar, ChannelNotStarted, IChannelObject, IContentProps } from '@kwirthmagnify/kwirth-common-front'
import { Alert, Box, Button, Chip, CircularProgress, Typography, useTheme } from '@mui/material'
import { Refresh } from '@mui/icons-material'
import { IRemoteData } from './RemoteData'
import { attachGuest, ERemoteState, IRemoteGuestLink, remoteGuestUrl } from './RemoteGuest'
import { RemoteIcon } from './RemoteIcon'

/*
    🔴 Without 'allow-same-origin', on purpose: the front inside runs the REMOTE Kwirth's extensions, and isolated
    like this they reach neither this Kwirth's data nor its session.
*/
const SANDBOX = 'allow-scripts allow-forms allow-popups allow-downloads allow-modals'
const ALLOW = 'clipboard-read *; clipboard-write *; fullscreen *'

const STATE_LABEL: Record<ERemoteState, string> = {
    [ERemoteState.CONNECTING]: 'Connecting',
    [ERemoteState.READY]: 'Connected',
    [ERemoteState.REFUSED]: 'Access refused',
    [ERemoteState.UNREACHABLE]: 'No connection'
}

const STATE_COLOR: Record<ERemoteState, 'default' | 'success' | 'error' | 'warning'> = {
    [ERemoteState.CONNECTING]: 'default',
    [ERemoteState.READY]: 'success',
    [ERemoteState.REFUSED]: 'error',
    [ERemoteState.UNREACHABLE]: 'warning'
}

interface IRemoteFrameProps {
    channelObject: IChannelObject
    accessString?: string       // the key of the start dialog's sign-in; without it, the cluster entry's credential
    userName?: string
}

const RemoteFrame: React.FC<IRemoteFrameProps> = ({ channelObject, accessString, userName }) => {
    const clusterName = channelObject.clusterName
    const mode = useTheme().palette.mode
    const modeRef = useRef(mode)
    modeRef.current = mode
    const linkRef = useRef<IRemoteGuestLink>()
    const frameRef = useRef<HTMLIFrameElement | null>(null)
    const [attempt, setAttempt] = useState(0)       // another attempt is another iframe, loaded from scratch
    const [state, setState] = useState(ERemoteState.CONNECTING)
    const [detail, setDetail] = useState<string>()
    const [shown, setShown] = useState(false)       // once the front is in, a cut does not cover it: it recovers by itself

    useEffect(() => {
        if (!frameRef.current) return
        setShown(false)
        const onState = (newState: ERemoteState, newDetail?: string) => {
            setState(newState)
            setDetail(newDetail)
            if (newState === ERemoteState.READY) setShown(true)
        }
        /*
            Read each time: the url carries the route ticket of the moment. The credential is the start dialog's
            sign-in, or else the cluster entry's own one.
        */
        const link = attachGuest(frameRef.current, () => {
            const credential = accessString ?? channelObject.accessString ?? ''
            // with the entry's credential, the user is the entry's: its session's, when it is signed in to as a user
            const entry = channelObject.clusters?.find(c => c.name === clusterName)
            const user = accessString ? userName : entry?.user
            // clusterUrl is the way to reach it (a router's route, with its ticket); entry.url is the Kwirth's own address
            return channelObject.clusterUrl ? { backendUrl: channelObject.clusterUrl, accessString: credential, clusterName, user, url: entry?.url, mode: modeRef.current } : undefined
        }, onState, () => channelObject.closeTab?.())     // Exit Kwirth inside: this tab is closed
        linkRef.current = link
        return link.detach
    }, [attempt, accessString])

    // the Kwirth inside follows the light/dark of this window
    useEffect(() => { linkRef.current?.refresh() }, [mode])

    // a session of the start dialog that expired is not reconnected: it is signed in to again, from the same dialog
    const signInAgain = accessString !== undefined && state === ERemoteState.REFUSED && channelObject.startChannel !== undefined
    const reconnect = () => {
        if (!signInAgain) {
            setAttempt(previous => previous + 1)
            return
        }
        (channelObject.data as IRemoteData).accessString = undefined
        channelObject.startChannel?.()
    }

    const failed = state === ERemoteState.REFUSED || state === ERemoteState.UNREACHABLE

    return (
        <>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
                <RemoteIcon fontSize='small' color='primary' />
                <Typography variant='subtitle2'>{clusterName}</Typography>
                <Chip size='small' variant='outlined' label={STATE_LABEL[state]} color={STATE_COLOR[state]} data-testid='remote-state' />
                <Typography variant='caption' color='text.secondary' noWrap sx={{ flex: 1 }}>{shown ? detail : ''}</Typography>
                {userName && <Typography variant='caption' color='text.secondary'>as {userName}</Typography>}
                <Button size='small' startIcon={<Refresh />} onClick={reconnect}>{signInAgain ? 'Sign in again' : 'Reconnect'}</Button>
            </Box>
            <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
                {/* another credential is another iframe too: the front inside announced itself to the link of the previous one, and does not again */}
                <iframe key={`${attempt}|${accessString ?? ''}`} ref={frameRef} title={`Kwirth of ${clusterName}`} sandbox={SANDBOX} allow={ALLOW} src={remoteGuestUrl()}
                    style={{ width: '100%', height: '100%', border: 0, display: 'block', visibility: shown ? 'visible' : 'hidden' }} />
                {!shown &&
                    <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4 }}>
                        {failed
                            ? <Alert severity={state === ERemoteState.REFUSED ? 'error' : 'warning'}>{detail ?? STATE_LABEL[state]}</Alert>
                            : <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
                                <CircularProgress size={28} />
                                <Typography variant='body2' color='text.secondary'>{detail ?? `Connecting to the Kwirth of ${clusterName}`}</Typography>
                            </Box>}
                    </Box>}
            </Box>
        </>
    )
}

export const RemoteTabContent: React.FC<IContentProps> = (props: IContentProps) => {
    const data = props.channelObject.data as IRemoteData | undefined

    /*
        The tab fills the window from wherever it starts. The top is measured against the PAGE (+ scrollY), not the
        viewport, and only while the tab is shown: hidden it measures 0. The observer looks at the tab itself too,
        because being shown again changes ITS size and not the page's.
    */
    const containerRef = useRef<HTMLDivElement | null>(null)
    const [containerTop, setContainerTop] = useState(0)
    useEffect(() => {
        const container = containerRef.current
        if (!container) return
        const update = () => { if (container.getClientRects().length > 0) setContainerTop(container.getBoundingClientRect().top + window.scrollY) }
        update()
        const observer = new ResizeObserver(update)
        observer.observe(document.body)
        observer.observe(container)
        return () => observer.disconnect()
    }, [])

    return (
        <>
            <ChannelAppBar channelObject={props.channelObject} icon={<RemoteIcon color='primary' />} name='Remote' />
            <Box ref={containerRef} sx={{ display: 'flex', flexDirection: 'column', height: `calc(100vh - ${containerTop}px)`, overflow: 'hidden' }}>
                {data?.started && <RemoteFrame channelObject={props.channelObject} accessString={data.accessString} userName={data.userName} />}
                {!data?.started &&
                    <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', px: 4 }}>
                        {data?.refusal
                            ? <Alert severity='info' data-testid='remote-refusal'>{data.refusal}</Alert>
                            : <ChannelNotStarted icon={<RemoteIcon color='primary' />} name='Remote' hint={`Remote not started. Start the channel to open the Kwirth of ${props.channelObject.clusterName}.`} channelObject={props.channelObject} />}
                    </Box>}
            </Box>
        </>
    )
}
