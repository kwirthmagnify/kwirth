import React, { useRef, useState } from 'react'
import { Autocomplete, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, TextField, Typography } from '@mui/material'
import { ISetupProps } from '@kwirthmagnify/kwirth-common-front'
import { TracesConfig, TracesInstanceConfig } from './TracesConfig'
import { ITracesInstanceConfig } from '../common/TracesTypes'

/*
    RF1: asked when the channel starts. The services go to the provider as its whitelist, so the spans of the
    others are never sent; empty is every service. They are typed, not picked: before the channel runs there
    is no list of services to pick from.
*/
const TracesSetup: React.FC<ISetupProps> = (props: ISetupProps) => {
    const previous: Partial<ITracesInstanceConfig> = props.setupConfig?.channelInstanceConfig ?? {}
    const config: TracesConfig = props.setupConfig?.channelConfig || new TracesConfig()
    const [services, setServices] = useState<string[]>(Array.isArray(previous.services) ? previous.services : [])
    // what is typed and not yet confirmed with Enter: OK takes it too, rather than dropping it without a word
    const [typing, setTyping] = useState('')
    const defaultRef = useRef<HTMLInputElement | null>(null)

    const ok = () => {
        const instanceConfig = new TracesInstanceConfig()
        instanceConfig.services = [...new Set([...services, typing].map(s => s.trim()).filter(s => s !== ''))]
        props.onChannelSetupClosed(props.channel, { channelId: props.channel.channelId, channelConfig: config, channelInstanceConfig: instanceConfig }, true, defaultRef.current?.checked || false)
    }

    const cancel = () => {
        props.onChannelSetupClosed(props.channel, { channelId: props.channel.channelId, channelConfig: undefined, channelInstanceConfig: undefined }, false, false)
    }

    return (
        <Dialog open={true} maxWidth={false} slotProps={{ paper: { sx: { width: 520, height: 300 } } }}>
            <DialogTitle>Traces</DialogTitle>
            <DialogContent sx={{ overflow: 'hidden' }}>
                <Stack spacing={1.5} sx={{ mt: 1 }}>
                    <Autocomplete
                        multiple
                        freeSolo
                        options={[]}
                        value={services}
                        onChange={(_e, value) => setServices(value.map(v => String(v)))}
                        inputValue={typing}
                        onInputChange={(_e, value) => setTyping(value)}
                        renderValue={(value, getItemProps) => value.map((option, index) => {
                            const { key, ...itemProps } = getItemProps({ index })
                            return <Chip key={key} size='small' label={option} {...itemProps} />
                        })}
                        renderInput={(params) => <TextField {...params} label='Services' placeholder={services.length === 0 ? 'All services' : ''} />}
                        data-testid='traces-setup-services'
                    />
                    <Typography variant='caption' sx={{ color: 'text.secondary' }}>
                        The value of <code>service.name</code> (<code>OTEL_SERVICE_NAME</code>) of each application, Enter after each one.
                        Leave it empty to see the traces of every service.
                    </Typography>
                </Stack>
            </DialogContent>
            <DialogActions>
                <FormControlLabel control={<Checkbox slotProps={{ input: { ref: defaultRef } }} />} label='Set as default' sx={{ width: '100%', ml: '8px' }} />
                <Button variant='outlined' onClick={ok}>OK</Button>
                <Button variant='outlined' onClick={cancel}>CANCEL</Button>
            </DialogActions>
        </Dialog>
    )
}

export { TracesSetup }
