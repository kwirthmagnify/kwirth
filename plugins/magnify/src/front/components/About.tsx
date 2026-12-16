import React from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Stack, Typography } from '@mui/material'

/*
    'About Kwirth', as Magnify shows it from its preferences. While Magnify was part of the core it opened
    the core's own About dialog; a plugin cannot, so it draws the same facts.

    Two versions, because they can differ: the application's (appVersion: the desktop, say) and that of the Kwirth
    the tab is connected to (kwirthVersion). Only the second was shown, as 'VERSION', so a desktop just upgraded and
    connected to an older in-cluster Kwirth seemed not to have been upgraded. The connected one is said when it is
    another. A core that does not send appVersion gets the single version it always had.
*/

interface IAboutProps {
    appVersion?: string
    kwirthVersion?: string
    onClose: () => void
}

const About: React.FC<IAboutProps> = (props: IAboutProps) => {
    const version = props.appVersion ?? props.kwirthVersion
    const connectedToAnother = props.kwirthVersion !== undefined && props.kwirthVersion !== version

    return (
        <Dialog open={true} onClose={props.onClose} disableRestoreFocus={true} maxWidth='xs' fullWidth>
            <DialogTitle>About Kwirth...</DialogTitle>
            <DialogContent>
                <Stack spacing={2} sx={{ p: 2, borderRadius: 2, backgroundColor: 'rgba(245,130,10,0.07)', border: '1px solid rgba(245,130,10,0.2)' }}>
                    <Box>
                        <Typography
                            variant='h5'
                            sx={{
                                fontWeight: 'bold',
                                color: '#f5820a'
                            }}>Kwirth</Typography>
                        <Typography variant='body2' sx={{
                            color: 'text.secondary'
                        }}>Kubernetes observability platform</Typography>
                    </Box>
                    <Divider />
                    <Stack spacing={1.5}>
                        <Box>
                            <Typography
                                variant='caption'
                                sx={{
                                    color: 'text.secondary',
                                    display: 'block'
                                }}>VERSION</Typography>
                            <Typography variant='body2'>{version ?? 'unknown'}</Typography>
                        </Box>
                        {connectedToAnother &&
                            <Box>
                                <Typography
                                    variant='caption'
                                    sx={{
                                        color: 'text.secondary',
                                        display: 'block'
                                    }}>CONNECTED KWIRTH</Typography>
                                <Typography variant='body2'>{props.kwirthVersion}</Typography>
                            </Box>
                        }
                        <Box>
                            <Typography
                                variant='caption'
                                sx={{
                                    color: 'text.secondary',
                                    display: 'block'
                                }}>HOMEPAGE</Typography>
                            <Typography variant='body2'><a href='https://kwirthmagnify.dev' target='_blank' rel='noreferrer'>kwirthmagnify.dev</a></Typography>
                        </Box>
                        <Box>
                            <Typography
                                variant='caption'
                                sx={{
                                    color: 'text.secondary',
                                    display: 'block'
                                }}>SOURCE CODE</Typography>
                            <Typography variant='body2'><a href='https://github.com/kwirthmagnify/kwirth' target='_blank' rel='noreferrer'>github.com/kwirthmagnify/kwirth</a></Typography>
                        </Box>
                    </Stack>
                    <Divider />
                    <Typography variant='caption' sx={{
                        color: 'text.secondary'
                    }}>© 2025 Kwirth contributors · Apache 2.0</Typography>
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={props.onClose}>OK</Button>
            </DialogActions>
        </Dialog>
    );
}

export { About }
