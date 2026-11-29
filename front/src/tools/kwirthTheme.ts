import { createTheme, PaletteMode, Theme } from '@mui/material'

/*
    Kwirth's MUI theme: the active theme extension's, when there is one loaded, or Kwirth's own.

    Out of App so that a tab's window of its own (plans/completed/tab-popout) paints exactly like the main window.
*/
export const buildKwirthTheme = (mode: PaletteMode, themeId?: string): Theme => (themeId && window.__kwirth_themes__?.[themeId])
        ? createTheme(window.__kwirth_themes__[themeId].getThemeOptions(mode))
        : createTheme({
        cssVariables: true,
        palette: { mode },
        components: {
            MuiCardHeader: {
                styleOverrides: {
                    root: ({ theme }) => ({
                        backgroundColor: theme.palette.mode === 'dark'
                            ? theme.palette.grey[900]
                            : theme.palette.grey[100],
                        borderBottom: `1px solid ${theme.palette.divider}`,
                    })
                }
            },

            MuiPaper: {
                styleOverrides: {
                    root: ({ theme }) => ({
                        // We remove the white elevation overlay in dark mode
                        backgroundImage: 'none !important',
                        // In dark mode we use our own dark grey from the cards
                        backgroundColor: theme.palette.mode === 'dark'
                            ? theme.palette.grey[900]
                            : theme.palette.background.paper,
                    }),
                },
            },

            MuiDialog: {
                defaultProps: {
                    slotProps: {
                        transition: {
                            onExit: () => { (document.activeElement as HTMLElement)?.blur() }
                        }
                    }
                },
                styleOverrides: {
                    root: ({ theme }) => ({
                        border: '1px',
                        borderColor: '#333',
                        borderStyle: 'solid',
                    }),
                    paper: ({ theme }) => ({
                        backgroundImage: 'none !important',
                        backgroundColor: theme.palette.mode === 'dark' ? '#121212' : '#fff',
                    }),
                },
            },

            MuiDialogTitle: {
                styleOverrides: {
                    root: ({ theme }) => ({
                        '&.MuiDialogTitle-root': {
                            backgroundColor: theme.palette.mode === 'dark'
                                ? theme.palette.grey[900]
                                : theme.palette.grey[100],
                            backgroundImage: 'none !important',
                            borderBottom: `1px solid ${theme.palette.divider}`,
                            paddingTop: theme.spacing(1),
                            paddingBottom: theme.spacing(1),
                            color: theme.palette.text.primary,
                        }
                    }),
                },
            },

            MuiDialogContent: {
                styleOverrides: {
                    root: ({ theme }) => ({
                        '.MuiDialogTitle-root + &': {
                            paddingTop: theme.spacing(2),
                        },
                        '&.MuiDialogContent-dividers': {
                            borderColor: theme.palette.divider,
                        }
                    }),
                },
            },

            MuiDialogActions: {
                styleOverrides: {
                    root: ({ theme }) => ({
                        backgroundColor: theme.palette.mode === 'dark'
                            ? theme.palette.grey[900]
                            : theme.palette.grey[50], // Un gris muy ligero en Light
                        borderTop: `1px solid ${theme.palette.divider}`,
                        padding: theme.spacing(1.5, 2),
                    }),
                },
            },

            MuiAppBar: {
                styleOverrides: {
                    root: ({ theme }) => ({
                        backgroundImage: 'none',
                        backgroundColor: theme.palette.mode === 'dark'
                            ? theme.palette.grey[900]
                            : theme.palette.primary.main,
                    }),
                },
            },

            MuiCssBaseline: {
                styleOverrides: (theme) => ({
                    '::-webkit-scrollbar': {
                        width: '8px',
                        height: '8px',
                    },
                    '::-webkit-scrollbar-thumb': {
                        backgroundColor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)',
                        borderRadius: '4px',
                    },
                    '::-webkit-scrollbar-track': {
                        background: 'transparent',
                    },
                    '::-webkit-scrollbar-corner': {
                        background: 'transparent',
                    },
                }),
            },
        },
    })
