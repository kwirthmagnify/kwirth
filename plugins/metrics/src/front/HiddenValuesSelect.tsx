import React from 'react'
import { Checkbox, ListItemText, MenuItem, Select } from '@mui/material'

/*
    A multi-select with checks over the values the OTLP sources bring (services, namespaces, pods). It keeps the values
    UNticked, not the ticked ones: a value that starts arriving later is seen without ticking it.
    A copy of Log's (plugins/log/src/front/HiddenValuesSelect.tsx): if a third plugin needs it, to kwirth-common-front.
*/
interface IHiddenValuesSelectProps {
    label: string                       // 'Service': its aria-label, and 'All services' / 'No service' in the box
    plural: string
    values: string[]                    // those received, sorted
    hidden: string[]
    setHidden: (hidden: string[]) => void
    disabled: boolean
    width: number
    labelOf?: (value: string) => string
    empty: string                       // what the open list says when nothing has arrived yet
    disabledValues?: string[]           // already hidden by the filter above (the cascade, kubeFilter): shown unticked and not clickable
}

export const HiddenValuesSelect: React.FC<IHiddenValuesSelectProps> = (props: IHiddenValuesSelectProps) => {
    const labelOf = props.labelOf ?? ((v: string) => v)
    const disabledValues = props.disabledValues ?? []
    const isTicked = (v: string) => !props.hidden.includes(v) && !disabledValues.includes(v)
    return (
        <Select<string[]> variant='standard' size='small' multiple displayEmpty disabled={props.disabled}
            value={props.values.filter(isTicked)}
            // a disabled value keeps what the user had chosen for it: when the filter above is ticked again, it comes back as it was
            onChange={(e) => { const ticked = e.target.value as string[]; props.setHidden(props.values.filter(v => disabledValues.includes(v) ? props.hidden.includes(v) : !ticked.includes(v))) }}
            renderValue={(sel) => sel.length === props.values.length ? `All ${props.plural}` : sel.length === 0 ? `No ${props.label.toLowerCase()}` : sel.map(labelOf).join(', ')}
            SelectDisplayProps={{ 'aria-label': props.label }} sx={{ width: props.width, mr: 1.5 }}>
            {props.values.length === 0 && <MenuItem disabled dense><ListItemText primary={props.empty} /></MenuItem>}
            {props.values.map(v => (
                <MenuItem key={v} value={v} dense disabled={disabledValues.includes(v)}>
                    <Checkbox size='small' checked={isTicked(v)} />
                    <ListItemText primary={labelOf(v)} />
                </MenuItem>
            ))}
        </Select>
    )
}
