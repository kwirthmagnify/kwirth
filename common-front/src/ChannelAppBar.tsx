import React from 'react'
import { AppBar, Box, Toolbar, Tooltip, Typography } from '@mui/material'
import type { IChannelObject } from './index'

/*
    The bar of a channel in full screen (0.5.94). In full screen the core hides its tab bar, and with it the only
    thing that said what the tab is and which cluster it is connected to: this bar brings it back — the extension's
    icon and name, the cluster's name beside them and the cluster's URL on the right. A basic bar, for any
    extension (the IRIA products have their own, richer one).

    It draws nothing outside full screen, so an extension puts it always, first thing in its tab, OUTSIDE the box
    that measures its own height: that box then fills what is left without subtracting anything by hand.
*/
export interface IChannelAppBarProps {
    channelObject: IChannelObject    // isFullscreen, clusterName and clusterUrl come from it
    icon: React.ReactNode            // the extension's icon
    name: string                     // the extension's display name: 'Asteroids'
    menu?: React.ReactNode           // optional (0.5.95): the menu's button (a hamburger), first of all, before the icon
    children?: React.ReactNode       // optional: something of the extension's own, between the name and the URL
}

const ChannelAppBar: React.FC<IChannelAppBarProps> = ({ channelObject, icon, name, menu, children }) => {
    if (channelObject.isFullscreen !== true) return null
    return (
        <AppBar position='sticky' color='default' elevation={1} sx={{ zIndex: 1300 }} data-testid='channel-app-bar'>
            <Toolbar sx={{ gap: 1.5 }}>
                {menu ? <Box sx={{ display: 'flex', alignItems: 'center', ml: -1, flexShrink: 0 }}>{menu}</Box> : null}
                <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>{icon}</Box>
                {/* the cluster's name and URL are cut when they do not fit (0.5.103), the tooltip has them whole.
                    minWidth 0 all the way down: a flex item never shrinks below its text without it */}
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}>
                    <Typography variant='h6' sx={{ fontWeight: 700, flexShrink: 0 }}>{name}</Typography>
                    {channelObject.clusterName ? <Tooltip title={channelObject.clusterName}>
                        <Typography variant='subtitle1' noWrap sx={{ fontWeight: 600, color: 'text.secondary', minWidth: 0, maxWidth: 320 }}>· {channelObject.clusterName}</Typography>
                    </Tooltip> : null}
                </Box>
                <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>{children}</Box>
                {channelObject.clusterUrl ? <Tooltip title={channelObject.clusterUrl}>
                    <Typography variant='caption' color='text.secondary' noWrap sx={{ minWidth: 0, maxWidth: 360 }}>{channelObject.clusterUrl}</Typography>
                </Tooltip> : null}
            </Toolbar>
        </AppBar>
    )
}

export { ChannelAppBar }
