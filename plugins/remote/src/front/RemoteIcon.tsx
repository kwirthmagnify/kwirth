import React from 'react'
import { SvgIcon, SvgIconProps } from '@mui/material'

/** The channel's icon: a window (your Kwirth) with another one inside it. */
export const RemoteIcon: React.FC<SvgIconProps> = (props) => (
    <SvgIcon {...props} viewBox='0 0 24 24'>
        <path d='M20 3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H4V7h16v12z' />
        <path d='M17 9H9a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-6a1 1 0 0 0-1-1zm-.5 6.5h-7V12h7v3.5z' />
        <circle cx='5.8' cy='13.2' r='1' />
    </SvgIcon>
)
