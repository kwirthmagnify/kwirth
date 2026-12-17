import React, { useState } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, Radio, RadioGroup, TextField, Typography } from '@mui/material'
import { Visibility, VisibilityOff } from '@mui/icons-material'
import { ISetupProps } from '@kwirthmagnify/kwirth-common-front'
import { ERemoteCredential, IRemoteConfig } from './RemoteConfig'
import { IRemoteData } from './RemoteData'
import { signInToRemote } from './RemoteLogin'

/*
    The start dialog: which credential the tab enters the other Kwirth with. The cluster entry's own one, or a user
    of that Kwirth signed in to here — whatever the entry is configured with. The sign-in is made before closing:
    a wrong password keeps the dialog open with the reason.
*/
export const RemoteSetup: React.FC<ISetupProps> = (props: ISetupProps) => {
    const previous = props.channelObject.config as IRemoteConfig | undefined
    const [credential, setCredential] = useState<ERemoteCredential>(previous?.credential ?? ERemoteCredential.CLUSTER)
    const [user, setUser] = useState(previous?.user ?? '')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)

    const asUser = credential === ERemoteCredential.USER
    const canStart = !busy && (!asUser || (user.trim() !== '' && password !== ''))

    const close = (config: IRemoteConfig | undefined) => {
        props.onChannelSetupClosed(props.channel, { channelId: props.channel.channelId, channelConfig: config, channelInstanceConfig: undefined }, config !== undefined, false)
    }

    const start = async () => {
        if (!canStart) return
        const data = props.channelObject.data as IRemoteData
        if (!asUser) {
            data.accessString = undefined
            data.userName = undefined
            close({ credential })
            return
        }
        const clusterUrl = props.channelObject.clusterUrl
        if (!clusterUrl) {
            setError('This cluster has no address to sign in to.')
            return
        }
        setBusy(true)
        setError('')
        try {
            data.accessString = await signInToRemote(clusterUrl, user.trim(), password)
            data.userName = user.trim()
            close({ credential, user: user.trim() })
        }
        catch (err) {
            setError(err instanceof Error ? err.message : String(err))
            setBusy(false)
        }
    }

    return (
        <Dialog open={true} slotProps={{ paper: { sx: { width: 540, maxWidth: '90vw' } } }}>
            <DialogTitle>Start Remote — {props.channelObject.clusterName}</DialogTitle>
            <DialogContent sx={{ height: 250, overflow: 'hidden' }}>
                <RadioGroup value={credential} onChange={(_event, value) => { setCredential(value as ERemoteCredential); setError('') }}>
                    <FormControlLabel sx={{ ml: 0 }} value={ERemoteCredential.CLUSTER} control={<Radio size='small' />} label={'Use the credential of the cluster entry'} />
                    <FormControlLabel sx={{ ml: 0 }} value={ERemoteCredential.USER} control={<Radio size='small' />} label={'Sign in as a user of that Kwirth'} />
                </RadioGroup>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1, pl: 4 }}>
                    <TextField size='small' variant='standard' label='User' value={user} disabled={!asUser || busy} onChange={event => setUser(event.target.value)}
                        slotProps={{ htmlInput: { autoComplete: 'off' } }} />
                    <TextField size='small' variant='standard' label='Password' value={password} disabled={!asUser || busy} type={showPassword ? 'text' : 'password'}
                        onChange={event => setPassword(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void start() }}
                        slotProps={{
                            htmlInput: { autoComplete: 'new-password' },
                            input: { endAdornment: <InputAdornment position='end'><IconButton size='small' disabled={!asUser} onClick={() => setShowPassword(shown => !shown)}>{showPassword ? <VisibilityOff fontSize='small' /> : <Visibility fontSize='small' />}</IconButton></InputAdornment> }
                        }} />
                    <Typography variant='caption' color='text.secondary'>The password is not kept: opening this tab again asks for it.</Typography>
                </Box>
            </DialogContent>
            <Box sx={{ px: 3, height: 76, overflow: 'auto' }}>
                {error && <Alert severity='error' data-testid='remote-signin-error'>{error}</Alert>}
            </Box>
            <DialogActions>
                <Button onClick={() => void start()} disabled={!canStart}>Start</Button>
                <Button onClick={() => close(undefined)}>Cancel</Button>
            </DialogActions>
        </Dialog>
    )
}
