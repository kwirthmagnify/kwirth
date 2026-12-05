import React, { useEffect, useState } from 'react'
import { Box, Button, Chip, Dialog, DialogActions, DialogTitle, Typography } from '@mui/material'
import { DialogTitleHelp } from './DialogTitleHelp'

/*
    The standard dialog: it draws the frame (fixed size), the title and the actions; the dialog that uses it only
    puts its body (`children`: a DialogContent, tabs + content, …).

    Two kinds:
      - CLOSE: only a Close button.
      - SAVE: Save / Cancel. Save is enabled only when something changed (`dirty`) and is off while `saveDisabled`.
        While dirty the title carries the 'unsaved changes' mark. Cancel with nothing changed closes; with changes
        the actions turn into "Discard your changes?" → Discard (closes without saving) / Keep editing.
        (Excubitor's Home settings is the reference this was copied from.)

    The actions bar: the dialog's own extra buttons (`actions`) on the left, then the error (`error`, fixed next to
    the buttons, never lost under the content's scroll), then the buttons on the right. While asking to discard,
    the question takes the whole left side.
*/

export enum EDialogKind {
    CLOSE = 'close',      // only Close
    SAVE = 'save'         // Save / Cancel, with unsaved changes + Discard / Keep editing
}

export interface IKwirthDialogProps {
    open: boolean
    kind: EDialogKind
    title: React.ReactNode
    width: number | string            // fixed size: never driven by the content
    height: number | string
    helpSection?: string              // DialogTitleHelp: section of the guide…
    docsUrl?: string                  // …and the docs it lives in
    onClose: () => void               // Close; Cancel / Discard; backdrop
    dirty?: boolean                   // SAVE: something differs from what was loaded
    onSave?: () => void               // SAVE: saves and closes (stays open only if it fails)
    saveDisabled?: boolean            // SAVE: validation, Save off even when dirty
    error?: string                    // next to the buttons
    actions?: React.ReactNode         // extra buttons on the left (e.g. Reset to defaults); hidden while confirming discard
    testId?: string
    children: React.ReactNode
}

const KwirthDialog: React.FC<IKwirthDialogProps> = ({ open, kind, title, width, height, helpSection, docsUrl, onClose, dirty, onSave, saveDisabled, error, actions, testId, children }) => {
    const [confirmDiscard, setConfirmDiscard] = useState(false)

    useEffect(() => {
        if (open) setConfirmDiscard(false)
    }, [open])

    // Asking to discard only makes sense while there is something to discard: putting things back as they were
    // (dirty → false) returns to Save / Cancel.
    useEffect(() => {
        if (!dirty) setConfirmDiscard(false)
    }, [dirty])

    const isSave = kind === EDialogKind.SAVE
    const titleContent = <>
        {title}
        {isSave && dirty && <Chip label='unsaved changes' size='small' color='warning' variant='outlined' />}
    </>

    return (
        <Dialog open={open} onClose={onClose} data-testid={testId} slotProps={{
            paper: { sx: { width, height, maxWidth: '95vw', maxHeight: '95vh' } }
        }}>
            {helpSection
                ? <DialogTitleHelp section={helpSection} docsUrl={docsUrl}>{titleContent}</DialogTitleHelp>
                : <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>{titleContent}</DialogTitle>}
            {children}
            <DialogActions sx={{ px: 3, gap: 1 }}>
                {confirmDiscard
                    ? <>
                        <Typography variant='body2' sx={{ flex: 1 }}>Discard your changes?</Typography>
                        <Button onClick={onClose} color='error'>Discard</Button>
                        <Button onClick={() => setConfirmDiscard(false)} variant='contained'>Keep editing</Button>
                      </>
                    : <>
                        {actions}
                        <Box sx={{ flex: 1 }}>
                            <Typography variant='body2' sx={{ color: 'error.main' }}>{error ?? ''}</Typography>
                        </Box>
                        {isSave
                            ? <>
                                <Button onClick={onSave} disabled={!dirty || !!saveDisabled} variant='contained'>Save</Button>
                                <Button onClick={() => dirty ? setConfirmDiscard(true) : onClose()} variant='outlined'>Cancel</Button>
                              </>
                            : <Button onClick={onClose} variant='outlined'>Close</Button>}
                      </>}
            </DialogActions>
        </Dialog>
    )
}

export { KwirthDialog }
