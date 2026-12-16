import React, { useState } from 'react';
import { Collapse, Divider, MenuItem, MenuList, Typography } from "@mui/material"
import { CallSplit, ChevronRight, Delete, Description, Download, Edit, ExpandMore, ExitToApp, FolderOpen, Home, Https, Hub, ImportExport, Info, Key, LockPerson, Memory, Palette, Person, RestartAlt, Save, SaveAs, Send, Settings, SmartToy, Upload, Construction } from '@kwirthmagnify/kwirth-common-front/icons'
import { Extension, Factory } from '../icons'
import { CreateNewFolder, FolderZip } from './icons'

enum MenuDrawerOption {
    NewWorkspace,
    LoadWorkspace,
    SaveWorkspace,
    SaveWorkspaceAs,
    DeleteWorkspace,
    ImportWorkspaces,
    ExportWorkspaces,
    SettingsUser,
    SettingsKwirth,
    SettingsExport,
    SettingsImport,
    ManageCluster,
    UserSecurity,
    ApiSecurity,
    ManagePlugins,
    ManageProviders,
    ManageSenders,
    ManageWebhooks,
    // ManageDaemons,
    ManageThemes,
    ManageHomepages,
    ManageIdps,
    ManageDocs,
    ManageAiToolsets,
    ManageDces,
    ManageRouters,
    ManageLogins,
    ManagePacks,
    AiProviders,
    AiModels,
    RestartKwirth,
    About,
    Exit
}

interface IMenuDrawerProps {
    optionSelected: (opt:MenuDrawerOption) => void
    uploadSelected: (a:React.ChangeEvent<HTMLInputElement>) => void
    selectedClusterName?: string
    hasAdminScope:boolean
    /** Inside a 'remote' tab (plans/remote): what belongs to the user's own Kwirth is disabled. */
    remote?: boolean
  }

const MenuDrawer: React.FC<IMenuDrawerProps> = (props:IMenuDrawerProps) => {
    const [workspacesOpen, setWorkspacesOpen] = useState(false)
    const [extensionsOpen, setExtensionsOpen] = useState(false)
    const [aiConfigOpen, setAiConfigOpen] = useState(false)

    const optionSelected = (opt:MenuDrawerOption) => {
        props.optionSelected(opt);
    }

    const selectWorkspace = (opt: MenuDrawerOption) => {
        setWorkspacesOpen(false)
        optionSelected(opt)
    }

    const selectExtension = (opt: MenuDrawerOption) => {
        setExtensionsOpen(false)
        optionSelected(opt)
    }

    const selectAiConfig = (opt: MenuDrawerOption) => {
        setAiConfigOpen(false)
        optionSelected(opt)
    }

    // why an option that needs a user of THIS Kwirth, or its window, is disabled inside a remote tab
    const notInRemote = props.remote && <Typography variant='caption' sx={{ ml: 1, color: 'text.secondary' }}>not in a remote tab</Typography>

    const menu=(
        <MenuList sx={{height:'85vh', minWidth: 320}}>
            <MenuItem disabled={props.remote} onClick={() => setWorkspacesOpen(prev => !prev)} sx={{ justifyContent: 'space-between' }}>
                <span><FolderOpen />&nbsp;Workspaces{notInRemote}</span>
                {workspacesOpen ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />}
            </MenuItem>
            <Collapse in={workspacesOpen} timeout="auto" unmountOnExit>
                <MenuList disablePadding>
                    <MenuItem sx={{ pl: 4 }} onClick={() => selectWorkspace(MenuDrawerOption.NewWorkspace)}><CreateNewFolder/>&nbsp;New workspace</MenuItem>
                    <MenuItem sx={{ pl: 4 }} onClick={() => selectWorkspace(MenuDrawerOption.LoadWorkspace)}><FolderOpen/>&nbsp;Load workspace</MenuItem>
                    <MenuItem sx={{ pl: 4 }} onClick={() => selectWorkspace(MenuDrawerOption.SaveWorkspace)}><Save/>&nbsp;Save workspace</MenuItem>
                    <MenuItem sx={{ pl: 4 }} onClick={() => selectWorkspace(MenuDrawerOption.SaveWorkspaceAs)}><SaveAs/>&nbsp;Save workspace as...</MenuItem>
                    <MenuItem sx={{ pl: 4 }} onClick={() => selectWorkspace(MenuDrawerOption.DeleteWorkspace)}><Delete/>&nbsp;Delete workspace...</MenuItem>
                    <MenuItem sx={{ pl: 4 }} onClick={() => selectWorkspace(MenuDrawerOption.ExportWorkspaces)}><ImportExport/>&nbsp;Export all workspaces</MenuItem>
                    <MenuItem sx={{ pl: 4 }} component='label'><input type="file" hidden accept=".kwirth.json" onChange={(event) => { setWorkspacesOpen(false); props.uploadSelected(event) }}/><ImportExport/>&nbsp;Import workspaces from file</MenuItem>
                </MenuList>
            </Collapse>
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.SettingsUser)} disabled={props.remote}><Settings/>&nbsp;User settings{notInRemote}</MenuItem>
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.SettingsKwirth)} disabled={props.selectedClusterName===undefined}><Settings/>&nbsp;Kwirth settings</MenuItem>
            {/*
                Portability is not a setting: it is an operation over the whole installation, extensions
                included. Two separate entries so each opens its own dialog directly.
            */}
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.SettingsExport)} disabled={props.selectedClusterName===undefined}><Download/>&nbsp;Kwirth export</MenuItem>
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.SettingsImport)} disabled={props.selectedClusterName===undefined}><Upload/>&nbsp;Kwirth import</MenuItem>
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.ManageCluster)} disabled={props.remote}><Edit/>&nbsp;Manage cluster list{notInRemote}</MenuItem>
            <Divider/>
            { props.hasAdminScope &&
                <div>
                    <MenuItem onClick={() => optionSelected(MenuDrawerOption.ApiSecurity)}><Key/>&nbsp;API Security</MenuItem>
                    <MenuItem onClick={() => optionSelected(MenuDrawerOption.UserSecurity)}><Person />&nbsp;User security</MenuItem>
                    <MenuItem onClick={() => setExtensionsOpen(prev => !prev)} sx={{ justifyContent: 'space-between' }}>
                        <span><Extension />&nbsp;Manage extensions</span>
                        {extensionsOpen ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />}
                    </MenuItem>
                    <Collapse in={extensionsOpen} timeout="auto" unmountOnExit>
                        <MenuList disablePadding>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManagePlugins)}><Extension />&nbsp;Plugins</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageProviders)}><Factory />&nbsp;Providers</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageSenders)}><Send />&nbsp;Senders</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageWebhooks)}><Https />&nbsp;Webhooks</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageThemes)}><Palette />&nbsp;Themes</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageHomepages)}><Home />&nbsp;Homepages</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageIdps)}><Key />&nbsp;Identity providers</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageDocs)}><Description />&nbsp;Documentation</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageAiToolsets)}><Construction />&nbsp;AI toolsets</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageDces)}><Hub />&nbsp;DCEs</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageRouters)}><CallSplit />&nbsp;Routers</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManageLogins)}><LockPerson />&nbsp;Login extensions</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectExtension(MenuDrawerOption.ManagePacks)}><FolderZip />&nbsp;Packs</MenuItem>
                        </MenuList>
                    </Collapse>
                    <MenuItem onClick={() => setAiConfigOpen(prev => !prev)} sx={{ justifyContent: 'space-between' }}>
                        <span><SmartToy />&nbsp;AI Config</span>
                        {aiConfigOpen ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />}
                    </MenuItem>
                    <Collapse in={aiConfigOpen} timeout="auto" unmountOnExit>
                        <MenuList disablePadding>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectAiConfig(MenuDrawerOption.AiProviders)}><SmartToy />&nbsp;AI Providers</MenuItem>
                            <MenuItem sx={{ pl: 4 }} onClick={() => selectAiConfig(MenuDrawerOption.AiModels)}><Memory />&nbsp;AI Models</MenuItem>
                        </MenuList>
                    </Collapse>
                    <MenuItem onClick={() => optionSelected(MenuDrawerOption.RestartKwirth)}><RestartAlt />&nbsp;Restart Kwirth</MenuItem>
                    <Divider/>
                </div>
            }
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.About)}><Info />&nbsp;About Kwirth...</MenuItem>
            <MenuItem onClick={() => optionSelected(MenuDrawerOption.Exit)} disabled={props.remote}><ExitToApp />&nbsp;Exit Kwirth{notInRemote}</MenuItem>
        </MenuList>
    )

    return menu
}

export { MenuDrawer, MenuDrawerOption }
