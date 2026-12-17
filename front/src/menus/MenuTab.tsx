import React from 'react'
import { Collapse, Divider, Menu, MenuItem, MenuList, Tooltip, Typography } from '@mui/material'
import { Check, Pause, PlayArrow, Delete, Stop, ExpandLess, ExpandMore, DriveFileRenameOutline, Info, FactCheck, Launch } from '@kwirthmagnify/kwirth-common-front/icons'
import { isDesktopRuntime } from '../tools/runtime'
import { isEmbeddedFront } from '../tools/EmbeddedFront'
import { Fullscreen } from '../icons'
import { KeyboardArrowLeft, KeyboardArrowRight, KeyboardDoubleArrowLeft, KeyboardDoubleArrowRight } from './icons'
import { ITabObject } from '../model/ITabObject'
import { BackChannelData } from '@kwirthmagnify/kwirth-common'

enum MenuTabOption {
    TabInfo,
    TabRename,
    TabSetDefault,
    TabMoveLeft,
    TabMoveRight,
    TabMoveFirst,
    TabMoveLast,
    TabRemove,
    TabRestoreParameters,
    FullScreen,
    PopOut,
    ChannelStart,
    ChannelPause,
    ChannelStop,
    PluginInfo
}

interface IMenuTabProps {
    onClose:() => void
    optionSelected: (opt:MenuTabOption) => void
    anchorMenuTab: Element
    tabs: ITabObject[]
    selectedTab?: ITabObject
    selectedTabIndex: number
    backChannels: BackChannelData[]
}

const MenuTab: React.FC<IMenuTabProps> = (props:IMenuTabProps) => {
    const [subMenuTabOpen, setSubmenuTabOpen] = React.useState(false)

    const pauseable = props.backChannels.find(c => c.id === props.selectedTab?.channel.channelId)

    // why 'Pop out' cannot be used for this tab, or undefined when it can
    const popOutDisabledReason = isDesktopRuntime()
        ? 'Not available in the desktop app'
        : isEmbeddedFront()
            ? 'Not available in an embedded Kwirth'
        : props.selectedTab?.channel.requirements.keepMounted
            ? 'This tab keeps its content mounted: it cannot move to another window'
        : props.selectedTabIndex < 0
            ? 'No tab selected'
            : props.selectedTab?.popout && !props.selectedTab.popout.closed
                ? 'This tab is already in its own window'
                : undefined

    return <Menu anchorEl={props.anchorMenuTab} open={Boolean(props.anchorMenuTab)} onClose={props.onClose}>
        <MenuList dense sx={{width:'40vh'}}>
            <MenuItem key='subtab' onClick={() => setSubmenuTabOpen(!subMenuTabOpen)} sx={{pl:3}}>Tab<Typography sx={{flexGrow:1}}></Typography>{subMenuTabOpen ? <ExpandLess/> : <ExpandMore/>}</MenuItem>
            <Collapse in={subMenuTabOpen} timeout="auto" unmountOnExit>
                <MenuItem key='tabi' onClick={() => props.optionSelected(MenuTabOption.TabInfo)} disabled={props.selectedTabIndex<0} sx={{pl:5}}><Info/>&nbsp;Information</MenuItem>
                <MenuItem key='tabr' onClick={() => props.optionSelected(MenuTabOption.TabRename)} disabled={props.selectedTabIndex<0} sx={{pl:5}}><DriveFileRenameOutline/>&nbsp;Rename</MenuItem>
                <MenuItem key='tabd' onClick={() => props.optionSelected(MenuTabOption.TabSetDefault)} disabled={props.selectedTabIndex<0} sx={{pl: props.selectedTab?.defaultTab?5:8}}> {props.selectedTab?.defaultTab && <Check/>} Set default tab for workspace</MenuItem>
                <MenuItem key='tabml' onClick={() => props.optionSelected(MenuTabOption.TabMoveLeft)} disabled={props.selectedTabIndex===0} sx={{pl:5}}><KeyboardArrowLeft/>Move to left</MenuItem>
                <MenuItem key='tabmr' onClick={() => props.optionSelected(MenuTabOption.TabMoveRight)} disabled={props.selectedTabIndex===props.tabs.length-1} sx={{pl:5}}><KeyboardArrowRight/>Move to right</MenuItem>
                <MenuItem key='tabms' onClick={() => props.optionSelected(MenuTabOption.TabMoveFirst)} disabled={props.selectedTabIndex===0} sx={{pl:5}}><KeyboardDoubleArrowLeft/>&nbsp;Move to start</MenuItem>
                <MenuItem key='tabme' onClick={() => props.optionSelected(MenuTabOption.TabMoveLast)} disabled={props.selectedTabIndex===props.tabs.length-1} sx={{pl:5}}><KeyboardDoubleArrowRight/>&nbsp;Move to end</MenuItem>
                <MenuItem key='tabrm' onClick={() => props.optionSelected(MenuTabOption.TabRemove)} sx={{pl:5}}><Delete/>&nbsp;Remove</MenuItem>
                <MenuItem key='restoreparms' onClick={() => props.optionSelected(MenuTabOption.TabRestoreParameters)} sx={{pl:5}}><FactCheck/>&nbsp;Restore tab parameters</MenuItem>
                <MenuItem key='fullscreen' onClick={() => props.optionSelected(MenuTabOption.FullScreen)} sx={{pl:5}}><Fullscreen/>&nbsp;Full screen (Ctrl+Shift+Enter)</MenuItem>
                {/* Always there; disabled, with the reason, where it cannot be done (plans/completed/tab-popout, D9) */}
                <Tooltip title={popOutDisabledReason ?? ''} placement='right'>
                    <span>
                        <MenuItem key='popout' onClick={() => props.optionSelected(MenuTabOption.PopOut)} disabled={popOutDisabledReason !== undefined} sx={{pl:5}}><Launch/>&nbsp;Pop out</MenuItem>
                    </span>
                </Tooltip>
            </Collapse>
            
            <MenuItem key='channelstart' onClick={() => props.optionSelected(MenuTabOption.ChannelStart)} disabled={props.selectedTab?.channelStarted}><PlayArrow/>&nbsp;Start</MenuItem>
            <MenuItem key='channelpause' onClick={() => props.optionSelected(MenuTabOption.ChannelPause)} disabled={!props.selectedTab?.channelStarted || !pauseable}>{props.selectedTab?.channelPaused?<><PlayArrow/>Resume</>:<><Pause/>Pause</>}</MenuItem>
            <MenuItem key='channelstop' onClick={() => props.optionSelected(MenuTabOption.ChannelStop)} disabled={!props.selectedTab?.channelStarted}><Stop/>&nbsp;Stop</MenuItem>
            <Divider/>
            <MenuItem key='plugininfo' onClick={() => props.optionSelected(MenuTabOption.PluginInfo)} disabled={props.selectedTabIndex<0}><Info/>&nbsp;Info</MenuItem>

        </MenuList>
    </Menu>
}

export { MenuTab, MenuTabOption }