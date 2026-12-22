import React from 'react'
import { SvgIcon, SvgIconProps } from '@mui/material'

/*
    This plugin's OWN icon: Timeline, from the common list, is already Iter's.

    ⚠️ The stroke attributes go on the <g>, NOT on the <SvgIcon>: MUI applies '.MuiSvgIcon-root { fill:
    currentColor }' through CSS, and up there the icon would come out filled. The same SVG is the 'icon'
    of package.json (the marketplace card): keep both in step.
*/

/**
 * A span waterfall: three bars, each starting later than its parent, joined by the lines of the tree.
 * Thick bars and thin joints, so that at 20 px it still reads as bars and not as a grid.
 */
export const TracesIcon = (props: SvgIconProps) => (
    <SvgIcon {...props} viewBox='0 0 24 24'>
        <g fill='none' stroke='currentColor' strokeLinecap='round' strokeLinejoin='round'>
            <path strokeWidth='3' d='M6.5 5.5H20M10.5 12H17M14.5 18.5H20' />
            <path strokeWidth='1.6' d='M4.5 7.5V12h3M8.5 14v4.5h3' />
        </g>
    </SvgIcon>
)
