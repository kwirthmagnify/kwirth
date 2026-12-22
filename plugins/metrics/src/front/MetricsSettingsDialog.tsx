import React from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, Typography } from '@mui/material'
import { DialogTitleHelp, docsUrl, otlpExportNote, otlpExportVariables } from '@kwirthmagnify/kwirth-common-front'
import { IMetricsExportInfo } from '../common/MetricsTypes'

/*
    The channel's settings, from the ⋮ of its bar (plans/otlp-metrics D11). Today only what the applications need to
    export their metrics here, read-only; whatever setting comes later goes in this same dialog.

    A fixed width and the height of its text, as Log's: read-only, nothing appears or disappears while it is open, so
    there is no jump to prevent, and a fixed height would only clip or leave a gap depending on the note's length.
*/
const SETTINGS_WIDTH = 900

// What the tab draws by default (D12): exporting more often than this is wasted, less often draws in steps
const EXPORT_INTERVAL_LINE = 'OTEL_METRIC_EXPORT_INTERVAL=15000'

interface IMetricsSettingsDialogProps {
    exportInfo?: IMetricsExportInfo
    clusterUrl?: string
    onClose: () => void
}

export const MetricsSettingsDialog: React.FC<IMetricsSettingsDialogProps> = ({ exportInfo, clusterUrl, onClose }) => (
    <Dialog open={true} onClose={onClose} maxWidth={false} data-testid='metrics-settings'>
        <DialogTitleHelp section='guide/extensions/plugins/metrics?id=opentelemetry-metrics' docsUrl={docsUrl(clusterUrl, 'core', 'kwirth')}>Metrics settings</DialogTitleHelp>
        <DialogContent>
          <Box sx={{ width: SETTINGS_WIDTH }}>
            <Typography variant='subtitle2'>Sending OpenTelemetry metrics to this Kwirth</Typography>
            <Typography variant='body2' sx={{ color: 'text.secondary', mt: 0.5 }}>
                Point the OpenTelemetry exporter of your applications here. Every SDK can do it with <code>http/protobuf</code>; Node.js also with <code>http/json</code>. gRPC (port 4317) is not accepted.
            </Typography>
            <Box component='pre' sx={{ fontSize: 12, bgcolor: 'action.hover', p: 1.5, borderRadius: 1, mt: 1.5, mb: 0, overflowX: 'auto' }} data-testid='metrics-settings-variables'>
                {otlpExportVariables(exportInfo?.inClusterEndpoint, clusterUrl, [EXPORT_INTERVAL_LINE])}
            </Box>
            <Typography variant='caption' component='div' sx={{ color: 'text.secondary', mt: 1.5 }} data-testid='metrics-settings-note'>
                {otlpExportNote(exportInfo?.inClusterEndpoint)}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions>
            <Button variant='outlined' onClick={onClose}>CLOSE</Button>
        </DialogActions>
    </Dialog>
)
