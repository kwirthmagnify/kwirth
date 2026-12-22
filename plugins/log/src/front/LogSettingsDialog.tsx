import React from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, Typography } from '@mui/material'
import { DialogTitleHelp, docsUrl } from '@kwirthmagnify/kwirth-common-front'
import { ILogExportInfo } from '../common/LogTypes'
import { exportNote, exportVariables } from './exportInfo'

/*
    The channel's settings, from the ⋮ of its bar. Today only what the applications need to export their logs here,
    read-only (see exportInfo); whatever setting comes later goes in this same dialog. Fixed size: what does not fit
    scrolls inside.
*/
interface ILogSettingsDialogProps {
    exportInfo?: ILogExportInfo
    clusterUrl?: string
    onClose: () => void
}

export const LogSettingsDialog: React.FC<ILogSettingsDialogProps> = ({ exportInfo, clusterUrl, onClose }) => (
    <Dialog open={true} onClose={onClose} maxWidth={false} slotProps={{ paper: { sx: { width: 960, height: 440 } } }} data-testid='log-settings'>
        <DialogTitleHelp section='guide/extensions/plugins/log?id=opentelemetry-logs' docsUrl={docsUrl(clusterUrl, 'core', 'kwirth')}>Log settings</DialogTitleHelp>
        <DialogContent sx={{ overflow: 'auto' }}>
            <Typography variant='subtitle2'>Sending OpenTelemetry logs to this Kwirth</Typography>
            <Typography variant='body2' sx={{ color: 'text.secondary', mt: 0.5 }}>
                Point the OpenTelemetry exporter of your applications here. Every SDK can do it with <code>http/protobuf</code>; Node.js also with <code>http/json</code>. gRPC (port 4317) is not accepted.
            </Typography>
            <Box component='pre' sx={{ fontSize: 12, bgcolor: 'action.hover', p: 1.5, borderRadius: 1, mt: 1.5, mb: 0, overflowX: 'auto' }} data-testid='log-settings-variables'>
                {exportVariables(exportInfo, clusterUrl)}
            </Box>
            <Typography variant='caption' component='div' sx={{ color: 'text.secondary', mt: 1.5 }} data-testid='log-settings-attributes'>
                Every OpenTelemetry log reaches the tab, with or without Kubernetes attributes; these are optional and give each log the names of its namespace, pod and container. <code>K8S_NAMESPACE</code> and <code>K8S_POD</code> come from the downward API (<code>metadata.namespace</code> and <code>metadata.name</code>), declared before <code>OTEL_RESOURCE_ATTRIBUTES</code>; <code>k8s.container.name</code> is optional. The help (?) has the whole <code>env</code> block.
            </Typography>
            <Typography variant='caption' component='div' sx={{ color: 'text.secondary', mt: 1 }} data-testid='log-settings-note'>
                {exportNote(exportInfo)}
            </Typography>
        </DialogContent>
        <DialogActions>
            <Button variant='outlined' onClick={onClose}>CLOSE</Button>
        </DialogActions>
    </Dialog>
)
