import React, { useEffect, useRef, useState } from 'react'
import { ChannelAppBar, ChannelNotStarted, ERemoteFrontState, IContentProps, IRemoteFront } from '@kwirthmagnify/kwirth-common-front'
import { Alert, Box, Button, Chip, CircularProgress, Typography } from '@mui/material'
import { Refresh } from '@mui/icons-material'
import { IRemoteData } from './RemoteData'
import { RemoteIcon } from './RemoteIcon'

/*
    🔴 Without 'allow-same-origin', on purpose: the front inside runs the REMOTE Kwirth's extensions, and isolated
    like this they reach neither this Kwirth's data nor its session.
*/
const SANDBOX = 'allow-scripts allow-forms allow-popups allow-downloads allow-modals'
const ALLOW = 'clipboard-read *; clipboard-write *; fullscreen *'

const STATE_LABEL: Record<ERemoteFrontState, string> = {
    [ERemoteFrontState.CONNECTING]: 'Connecting',
    [ERemoteFrontState.READY]: 'Connected',
    [ERemoteFrontState.REFUSED]: 'Access refused',
    [ERemoteFrontState.UNREACHABLE]: 'No connection'
}

const STATE_COLOR: Record<ERemoteFrontState, 'default' | 'success' | 'error' | 'warning'> = {
    [ERemoteFrontState.CONNECTING]: 'default',
    [ERemoteFrontState.READY]: 'success',
    [ERemoteFrontState.REFUSED]: 'error',
    [ERemoteFrontState.UNREACHABLE]: 'warning'
}

interface IRemoteFrameProps {
    remoteFront: IRemoteFront
    clusterName: string
}

const RemoteFrame: React.FC<IRemoteFrameProps> = ({ remoteFront, clusterName }) => {
    const frameRef = useRef<HTMLIFrameElement | null>(null)
    const [attempt, setAttempt] = useState(0)       // another attempt is another iframe, loaded from scratch
    const [state, setState] = useState(ERemoteFrontState.CONNECTING)
    const [detail, setDetail] = useState<string>()
    const [shown, setShown] = useState(false)       // once the front is in, a cut does not cover it: it recovers by itself

    useEffect(() => {
        if (!frameRef.current) return
        setShown(false)
        return remoteFront.attach(frameRef.current, (newState, newDetail) => {
            setState(newState)
            setDetail(newDetail)
            if (newState === ERemoteFrontState.READY) setShown(true)
        })
    }, [remoteFront, attempt])

    const failed = state === ERemoteFrontState.REFUSED || state === ERemoteFrontState.UNREACHABLE

    return (
        <>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.5, borderBottom: 1, borderColor: 'divider' }}>
                <RemoteIcon fontSize='small' color='primary' />
                <Typography variant='subtitle2'>{clusterName}</Typography>
                <Chip size='small' variant='outlined' label={STATE_LABEL[state]} color={STATE_COLOR[state]} data-testid='remote-state' />
                <Typography variant='caption' color='text.secondary' noWrap sx={{ flex: 1 }}>{shown ? detail : ''}</Typography>
                <Button size='small' startIcon={<Refresh />} onClick={() => setAttempt(previous => previous + 1)}>Reconnect</Button>
            </Box>
            <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
                <iframe key={attempt} ref={frameRef} title={`Kwirth of ${clusterName}`} sandbox={SANDBOX} allow={ALLOW} src={remoteFront.url}
                    style={{ width: '100%', height: '100%', border: 0, display: 'block', visibility: shown ? 'visible' : 'hidden' }} />
                {!shown &&
                    <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 4 }}>
                        {failed
                            ? <Alert severity={state === ERemoteFrontState.REFUSED ? 'error' : 'warning'}>{detail ?? STATE_LABEL[state]}</Alert>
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
    const remoteFront = props.channelObject.remoteFront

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
                {data?.started && remoteFront && <RemoteFrame remoteFront={remoteFront} clusterName={props.channelObject.clusterName} />}
                {(!data?.started || !remoteFront) &&
                    <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', px: 4 }}>
                        {remoteFront
                            ? <ChannelNotStarted icon={<RemoteIcon color='primary' />} name='Remote' hint={`Remote not started. Start the channel to open the Kwirth of ${props.channelObject.clusterName}.`} channelObject={props.channelObject} />
                            : <Alert severity='warning'>This version of Kwirth cannot open another Kwirth in a tab: it has to be updated.</Alert>}
                    </Box>}
            </Box>
        </>
    )
}
