import React from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, Typography } from '@mui/material'
import { DialogTitleHelp, docsUrl, otlpExportNote, otlpExportVariables } from '@kwirthmagnify/kwirth-common-front'
import { ITracesExportInfo } from '../common/TracesTypes'

/*
    The channel's settings, from the ⋮ of its bar. Today only what the applications need to export here, read-only,
    with the texts every OTLP plugin shares (kwirth-common-front); whatever setting comes later goes in this same
    dialog. Fixed size: what does not fit scrolls inside.
*/
interface ITracesSettingsDialogProps {
    exportInfo?: ITracesExportInfo
    clusterUrl?: string
    onClose: () => void
}

export const TracesSettingsDialog: React.FC<ITracesSettingsDialogProps> = ({ exportInfo, clusterUrl, onClose }) => (
    <Dialog open={true} onClose={onClose} maxWidth={false} slotProps={{ paper: { sx: { width: 640, height: 380 } } }} data-testid='traces-settings'>
        <DialogTitleHelp section='guide/extensions/plugins/traces?id=sending-traces-to-kwirth' docsUrl={docsUrl(clusterUrl, 'core', 'kwirth')}>Traces settings</DialogTitleHelp>
        <DialogContent sx={{ overflow: 'auto' }}>
            <Typography variant='subtitle2'>Sending traces to this Kwirth</Typography>
            <Typography variant='body2' sx={{ color: 'text.secondary', mt: 0.5 }}>
                Point the OpenTelemetry exporter of your applications here. Every SDK can do it with <code>http/protobuf</code>; Node.js also with <code>http/json</code>. gRPC (port 4317) is not accepted.
            </Typography>
            <Box component='pre' sx={{ fontSize: 12, bgcolor: 'action.hover', p: 1.5, borderRadius: 1, mt: 1.5, mb: 0, overflowX: 'auto' }} data-testid='traces-settings-variables'>
                {otlpExportVariables(exportInfo?.inClusterEndpoint, clusterUrl)}
            </Box>
            <Typography variant='caption' component='div' sx={{ color: 'text.secondary', mt: 1.5 }} data-testid='traces-settings-note'>
                {otlpExportNote(exportInfo?.inClusterEndpoint)}
            </Typography>
        </DialogContent>
        <DialogActions>
            <Button variant='outlined' onClick={onClose}>CLOSE</Button>
        </DialogActions>
    </Dialog>
)
