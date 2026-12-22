import React from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, Typography } from '@mui/material'
import { DialogTitleHelp, docsUrl } from '@kwirthmagnify/kwirth-common-front'

/*
    The channel's settings, from the ⋮ of its bar. Today only what the applications need to export here, read-only;
    whatever setting comes later goes in this same dialog. Fixed size: what does not fit scrolls inside.
*/
interface ITracesSettingsDialogProps {
    clusterUrl?: string
    onClose: () => void
}

export const exportVariables = (clusterUrl?: string): string =>
    `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=${clusterUrl ?? ''}/provider/otlp
OTEL_SERVICE_NAME=<your-service>`

export const TracesSettingsDialog: React.FC<ITracesSettingsDialogProps> = ({ clusterUrl, onClose }) => (
    <Dialog open={true} onClose={onClose} maxWidth={false} slotProps={{ paper: { sx: { width: 640, height: 380 } } }} data-testid='traces-settings'>
        <DialogTitleHelp section='guide/extensions/plugins/traces?id=sending-traces-to-kwirth' docsUrl={docsUrl(clusterUrl, 'core', 'kwirth')}>Traces settings</DialogTitleHelp>
        <DialogContent sx={{ overflow: 'auto' }}>
            <Typography variant='subtitle2'>Sending traces to this Kwirth</Typography>
            <Typography variant='body2' sx={{ color: 'text.secondary', mt: 0.5 }}>
                Point the OpenTelemetry exporter of your applications here. Every SDK can do it with <code>http/protobuf</code>; Node.js also with <code>http/json</code>. gRPC (port 4317) is not accepted.
            </Typography>
            <Box component='pre' sx={{ fontSize: 12, bgcolor: 'action.hover', p: 1.5, borderRadius: 1, mt: 1.5, mb: 0, overflowX: 'auto' }} data-testid='traces-settings-variables'>
                {exportVariables(clusterUrl)}
            </Box>
            <Typography variant='caption' component='div' sx={{ color: 'text.secondary', mt: 1.5 }}>
                The endpoint is the address of this Kwirth as your browser reaches it. From inside the cluster, use the address of the Kwirth service instead (its root path included). The OpenTelemetry provider must be installed.
            </Typography>
        </DialogContent>
        <DialogActions>
            <Button variant='outlined' onClick={onClose}>CLOSE</Button>
        </DialogActions>
    </Dialog>
)
