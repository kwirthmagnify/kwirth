import React, { useState } from 'react'
import { Button, Chip, Typography } from '@mui/material'

/*
    The Save / Cancel of a configuration dialog, with the discard confirmation every product already had copied by
    hand (Excubitor's Home settings is the reference; Specula, Ianus, llm-router and the core's AI assist had the
    same block):

      - Save is enabled only when something changed (`dirty`), and also off while `saveDisabled` (validation).
      - Cancel with nothing changed closes. With changes it asks first: "Discard your changes?" → Discard (closes
        without saving) or Keep editing (back to the dialog).

    It renders the BUTTONS, not the DialogActions: the dialog keeps its own DialogActions (`sx={{ px: 3, gap: 1 }}`)
    and may put its own actions to the left (e.g. "Reset to defaults"). The confirmation text takes the free space
    (`flex: 1`). Put <UnsavedChip /> next to the title so the change is visible before closing.

    The dialog's own onClose (backdrop, Escape) is the dialog's business: pass `dirty ? undefined : onClose` so a
    stray click outside does not throw the changes away.
*/

export interface IConfigDialogActionsProps {
    dirty: boolean              // something differs from what was loaded
    onSave: () => void          // saves (and closes, unless the back rejects it)
    onDiscard: () => void       // closes without saving
    saveDisabled?: boolean      // validation: Save stays off even when dirty
    saveTestId?: string         // data-testid of the Save button
}

const ConfigDialogActions: React.FC<IConfigDialogActionsProps> = ({ dirty, onSave, onDiscard, saveDisabled, saveTestId }) => {
    const [confirmDiscard, setConfirmDiscard] = useState(false)

    if (confirmDiscard) return (
        <>
            <Typography variant='body2' sx={{ flex: 1 }}>Discard your changes?</Typography>
            <Button onClick={onDiscard} color='error'>Discard</Button>
            <Button onClick={() => setConfirmDiscard(false)} variant='contained'>Keep editing</Button>
        </>
    )
    return (
        <>
            <Button onClick={onSave} disabled={!dirty || !!saveDisabled} variant='contained' data-testid={saveTestId}>Save</Button>
            <Button onClick={() => dirty ? setConfirmDiscard(true) : onDiscard()} variant='outlined'>Cancel</Button>
        </>
    )
}

/** The "unsaved changes" mark for a configuration dialog's title, shown while it is dirty. */
const UnsavedChip: React.FC = () => <Chip label='unsaved changes' size='small' color='warning' variant='outlined' />

export { ConfigDialogActions, UnsavedChip }
