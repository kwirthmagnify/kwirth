import React, { useContext, useEffect, useRef, useState } from 'react'
import { Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton, MenuItem, Select, Stack, TextField, Tooltip, Typography } from '@mui/material'
import { MsgBoxButtons, MsgBoxYesNo } from '../../tools/MsgBox'
import { CheckCircle, Delete, Download, FolderOpen, Refresh, Settings, ViewList } from '@kwirthmagnify/kwirth-common-front/icons'
import { Upgrade, ViewModule } from '../../icons'
import { DialogTitleHelp, docsUrl } from '@kwirthmagnify/kwirth-common-front'
import { EExtensionTag, EExtensionType, extensionTagsOf, versionGreaterThan } from '@kwirthmagnify/kwirth-common'
import { SessionContext, SessionContextType } from '../../model/SessionContext'
import { addDeleteAuthorization, addGetAuthorization, addPostAuthorization } from '../../tools/AuthorizationManagement'
import { compactChip, PUBLIC_MARKETPLACE_LABEL } from './MarketplaceBadge'
import { ERestartAction } from './extensionRestart'
import { useEscapeToClose } from '../../tools/useKeyboard'
import { EChipIcon, EManagerSection, IExtensionAction, IExtensionChip, IExtensionManagerDescriptor, IExtensionRequirement } from './extensionManagerModel'
import { ExtensionCard, extensionRowCells, EXTENSION_ROW_COLUMNS } from './ExtensionCard'

/*
    The GENERIC extension management dialog (plan: plans/completed/extension-managers-ui/PLAN.md).

    It replaces the skeleton that was copied eleven times: two sections with their filter, a card/list
    toggle serving both (rule 5), a catalogue grouped by key with its versions sorted, installation from
    catalogue / URL / file, refreshing the catalogue by invalidating the back end's cache, provenance,
    the error line and closing.

    Whatever is a type's own comes in through its descriptor, never by copying this.
*/

// The minimum the generic dialog needs from any installed or catalogue entry. Each type has its own
// shape; the generic dialog only looks at this and leaves the rest to the descriptor.
interface IMinimalEntry {
    /*
        Optional because not everything installed has one: a bundled IdP connector comes inside Kwirth
        and carries no version of its own. In the CATALOGUE it is always there — it is what gets chosen
        in the dropdown.
    */
    version?: string
    url?: string
    marketplaceId?: string
    marketplaceLabel?: string
    requiresRestart?: boolean
    /*
        Dependencies between extensions, exactly as they come in the manifest. ANY type may declare them
        —even though until now only plugins and providers looked at them, each with its own copy— so the
        generic one understands them: `requires` blocks installing when missing, `uses` is only reported.
    */
    requires?: IExtensionRequirement[]
    uses?: IExtensionRequirement[]
    /*
        What it is for (plans/completed/extension-taxonomy). Generic like the dependencies: every type's manifest
        entries and installed metadata carry it, so it is painted and filtered here for all eleven.
    */
    tags?: EExtensionTag[]
}

interface IExtensionManagerDialogProps<TInstalled extends IMinimalEntry, TEntry extends IMinimalEntry> {
    descriptor: IExtensionManagerDescriptor<TInstalled, TEntry>
    onClose: () => void
    onRestartRequired?: (extension: string, action: ERestartAction) => void
}

/** The minimum for judging a requirement: what is installed of that type and with which version. */
interface IVersionedRef {
    id: string
    version: string
}

/** An installed plugin, which is what the plugin selector offers. */
interface IInstalledPluginRef {
    id: string
    displayName?: string
}

/*
    An entry's plugin selector (see IPluginSelectorSpec).

    ⚠️ It lives OUTSIDE the dialog on purpose. Defined inside, every render would create a new component
    type and React would unmount and remount it: the dropdown would close by itself when typing in the
    filter.
*/
const PluginMultiSelect: React.FC<{
    plugins: IInstalledPluginRef[]
    selected: string[]
    tooltip: string
    emptyLabel: string
    error?: string
    onChange: (pluginIds: string[]) => void
}> = ({ plugins, selected, tooltip, emptyLabel, error, onChange }) => {
    // While the dropdown is open there is NO tooltip: it draws over the list and covers the first
    // options. With an empty title, MUI does not show it — simpler than controlling it with `open`.
    const [abierto, setAbierto] = useState(false)
    // With several selected the value does not fit, so the tooltip carries it whole: the dropdown is of
    // FIXED width and what overflows is clipped.
    const titulo = error || (selected.length > 0 ? <><b>{selected.join(', ')}</b><br />{tooltip}</> : tooltip)
    return (
    <Tooltip title={abierto ? '' : titulo} disableInteractive>
        <Select multiple size='small' displayEmpty value={selected} error={Boolean(error)}
            onOpen={() => setAbierto(true)} onClose={() => setAbierto(false)}
            onChange={e => onChange(e.target.value as string[])}
            // The empty text is drawn, not left blank: "nobody uses it" is the default state and is
            // exactly what explains why a freshly installed extension "does nothing".
            renderValue={sel => (sel as string[]).length === 0
                ? <em style={{ fontSize: '0.7rem', opacity: 0.5 }}>{emptyLabel}</em>
                : (sel as string[]).join(', ')}
            // ⚠️ FIXED width, not minWidth: with minWidth the dropdown grows with every granted plugin and
            // throws the card out of line — and the cards of a grid do not change size with their content.
            sx={{
                // flexShrink 0: without it, it shrinks when the neighbouring chip is wider ('12 tools' vs
                // '3 tools') and the cards stop aligning with each other.
                height: 22, fontSize: '0.7rem', width: 110, minWidth: 110, maxWidth: 110, flexShrink: 0,
                '& .MuiSelect-select': { py: 0, px: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
            }}>
            {/* Con casilla: sin ella un desplegable no parece de seleccion multiple y nadie prueba a
                marcar dos. Mismo criterio que el ToolSelector de common-ai. */}
            {plugins.map(p => (
                <MenuItem key={p.id} value={p.id} sx={{ fontSize: '0.7rem', py: 0.25 }}>
                    <Checkbox size='small' checked={selected.includes(p.id)} sx={{ p: 0.5 }} />
                    {p.displayName || p.id}
                </MenuItem>
            ))}
        </Select>
    </Tooltip>
    )
}

/*
    A section's filter by tags (plans/completed/extension-taxonomy): a multi-select of the tags that section uses,
    and a Clear.

    FIXED width: ticking tags must not move the row. Visible and disabled while the section carries no
    tags, never hidden. Outside the dialog for the same reason as PluginMultiSelect: defined inside, every
    render would remount it and close the dropdown.
*/
const TagFilter: React.FC<{
    label: string
    options: EExtensionTag[]
    value: EExtensionTag[]
    onChange: (tags: EExtensionTag[]) => void
}> = ({ label, options, value, onChange }) => {
    // While the dropdown is open there is NO tooltip: it drew over the list and hid the first options.
    const [open, setOpen] = useState(false)
    return (<>
    <Tooltip title={open ? '' : value.length ? `Showing what carries ALL of: ${value.join(', ')}` : 'Filter by tags: ticking several shows what carries all of them'} disableInteractive>
        <Select multiple size='small' displayEmpty value={value} disabled={options.length === 0}
            open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}
            inputProps={{ 'aria-label': label }}
            onChange={e => onChange(e.target.value as EExtensionTag[])}
            renderValue={sel => (sel as EExtensionTag[]).length === 0
                ? <em style={{ opacity: 0.6 }}>All tags</em>
                : (sel as EExtensionTag[]).join(' + ')}
            // No height of its own: the same padding and font as the text filter beside it (4px 8px,
            // 0.75rem), so both measure the same by construction. A fixed 30 left it 5px taller.
            sx={{
                fontSize: '0.75rem', width: 200, minWidth: 200, maxWidth: 200, flexShrink: 0,
                '& .MuiSelect-select': { py: '4px', px: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
            }}>
            {options.map(t => (
                <MenuItem key={t} value={t} sx={{ fontSize: '0.75rem', py: 0.25 }}>
                    <Checkbox size='small' checked={value.includes(t)} sx={{ p: 0.5 }} />
                    {t}
                </MenuItem>
            ))}
        </Select>
    </Tooltip>
    <Tooltip title='Clear tags filter'>
        <span>
            <Button size='small' variant='text' aria-label={`Clear: ${label}`} disabled={value.length === 0} onClick={() => onChange([])} sx={{ minWidth: 0, fontSize: '0.7rem' }}>Clear</Button>
        </span>
    </Tooltip>
    </>)
}

const ExtensionManagerDialog =<TInstalled extends IMinimalEntry, TEntry extends IMinimalEntry>(
    props: IExtensionManagerDialogProps<TInstalled, TEntry>
) => {
    const { descriptor: d } = props
    const { accessString, backendUrl, pageUrl } = useContext(SessionContext) as SessionContextType
    const escapeRef = useEscapeToClose(props.onClose)

    const [installed, setInstalled] = useState<TInstalled[]>([])
    const [available, setAvailable] = useState<TEntry[]>([])
    const [loadingManifest, setLoadingManifest] = useState(false)
    /*
        🔴 SETS, not a single key each.

        They used to hold ONE key, and pressing Install on a second card overwrote the first: its
        spinner vanished, its button became pressable again, and when the first install finished its
        `finally` cleared the key of the SECOND, still in flight. Pressing two in a row — which is what
        anybody installing several toolsets does — left both buttons live and two installs racing.

        The race itself was in the back end (see IndexLock.ts) and is fixed there; this is the other
        half: a button for something already in flight must not be pressable at all.
    */
    const [installingKeys, setInstallingKeys] = useState<Set<string>>(new Set())
    const [uninstallingKeys, setUninstallingKeys] = useState<Set<string>>(new Set())
    const [updatingKeys, setUpdatingKeys] = useState<Set<string>>(new Set())

    /** Adds or removes a key from one of the in-flight sets, always on a NEW Set so React re-renders. */
    const markBusy = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string, busy: boolean) =>
        setter(prev => {
            const next = new Set(prev)
            if (busy) next.add(key)
            else next.delete(key)
            return next
        })
    const [installingCustom, setInstallingCustom] = useState(false)
    const [installingFile, setInstallingFile] = useState(false)
    const [customUrl, setCustomUrl] = useState('')
    const [installedFilter, setInstalledFilter] = useState('')
    const [availableFilter, setAvailableFilter] = useState('')
    /*
        Filters by tags, one per section, independent like the text filters. They start EMPTY = no filter;
        every tag ticked narrows (AND, see tagsMatch).
    */
    const [tagFilter, setTagFilter] = useState<EExtensionTag[]>([])
    const [installedTagFilter, setInstalledTagFilter] = useState<EExtensionTag[]>([])
    const [selectedVersions, setSelectedVersions] = useState<Record<string, string>>({})
    const [viewMode, setViewMode] = useState<'card' | 'list'>('card')
    const [configuring, setConfiguring] = useState<TInstalled | undefined>()
    const [error, setError] = useState<string | undefined>()
    const [msgBox, setMsgBox] = useState(<></>)
    const fileInputRef = useRef<HTMLInputElement>(null)

    // Plugin selector: the plugin list is asked for ONCE for the whole dialog, not once per card.
    const [crossInstalled, setCrossInstalled] = useState<Record<string, IVersionedRef[]>>({})
    const [plugins, setPlugins] = useState<IInstalledPluginRef[]>([])
    const [pluginSel, setPluginSel] = useState<Record<string, string[]>>({})
    const [pluginSelError, setPluginSelError] = useState<Record<string, string>>({})

    /*
        🔴 Which refresh is the NEWEST. Every install and uninstall refreshes the list when it finishes,
        so several can be in flight at once — and responses do not come back in the order they were
        asked for. An older one landing last painted a list that predated the newest install, which
        looked exactly like "it did not install": the extension was there, the screen said it was not,
        and pressing again got 'already installed' from the back end.

        A ref and not state: it is compared inside an async function that captured its own render.
    */
    const loadSeq = useRef(0)

    const loadInstalled = async () => {
        const mine = ++loadSeq.current
        try {
            const res = await fetch(`${backendUrl}${d.endpoints.installed}`, addGetAuthorization(accessString))
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const data = await res.json() as TInstalled[]
            if (mine !== loadSeq.current) return   // a newer refresh already answered: this one is stale
            /*
                The TYPE's data is loaded BEFORE painting what is installed, not after.

                The other way round showed a flicker: the first render arrived with that data still
                empty —in IdP, every connector as 'not configured'— and a second render corrected it a
                few milliseconds later. Painting what is installed last, the chip comes out right first time.

                A failure here is not allowed to bring the list down: without the type's data it is
                painted just the same, with the chips in their default state.
            */
            if (d.loadExtraData) await d.loadExtraData().catch(() => undefined)
            // checked again: loadExtraData is another await, and a newer refresh may have finished during it
            if (mine !== loadSeq.current) return
            setInstalled(d.filterInstalled ? data.filter(d.filterInstalled) : data)
        }
        catch (err) {
            setError(`Failed to load installed ${d.noun.plural}: ${err}`)
        }
    }

    // refresh: the back end caches each manifest for 5 minutes, so refreshing has to ask explicitly for it
    // to be invalidated. Without this the button refreshes nothing and a freshly published extension does
    // not appear until the TTL expires.
    const fetchManifest = async (refresh = false) => {
        setError(undefined)
        setLoadingManifest(true)
        try {
            const res = await fetch(`${backendUrl}/core/marketplace/${d.extensionType}${refresh ? '?refresh=true' : ''}`, addGetAuthorization(accessString))
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const entradas = await res.json() as TEntry[]
            setAvailable(entradas)
            await loadRequirementTargets(entradas)
        }
        catch {
            setAvailable([])   // un catalogo vacio no es un error: puede no haber manifest de este tipo
        }
        finally {
            setLoadingManifest(false)
        }
    }

    /*
        What is installed of OTHER types, so as to be able to say whether a catalogue entry's
        requirements are met. Only what is needed is asked for: if nothing declares requirements,
        nothing is asked for.
    */
    const loadRequirementTargets = async (entradas: TEntry[]) => {
        const tipos = new Set(entradas.flatMap(e => [...(e.requires ?? []), ...(e.uses ?? [])]).map(r => r.extensionType).filter(t => t !== d.extensionType))
        if (tipos.size === 0) return
        const resultados: Record<string, IVersionedRef[]> = {}
        await Promise.all([...tipos].map(async t => {
            /*
                '/core/<plural of the type>', and every type follows it: the installed list of a type is
                the ROOT of its route. It used to be '/core/<type>s' flat, which 404'd for 'dce' (served
                at '/core/dce', singular) and for 'idp' (which hung off '/idp' and whose root meant the
                instances, not the connectors). A 404 read as 'requirement not met', so a plugin needing
                an installed DCE could never be installed however installed the DCE was. Those two routes
                were straightened out instead of being special-cased here.

                'docs' is the only type whose name is already plural, which is why this is the plural and
                not a bare '+ s': '/core/docss' would be nothing.
            */
            const plural = t.endsWith('s') ? t : `${t}s`
            try {
                const r = await fetch(`${backendUrl}/core/${plural}`, addGetAuthorization(accessString))
                if (r.ok) resultados[t] = await r.json()
            }
            catch { /* si no se puede saber, el requisito se da por no cumplido y se dice en el tooltip */ }
        }))
        setCrossInstalled(resultados)
    }

    /** A requirement is met when it is installed and with a sufficient version. */
    const requirementMet = (req: IExtensionRequirement): boolean => {
        const lista: IVersionedRef[] = req.extensionType === d.extensionType
            ? installed.filter(e => e.version).map(e => ({ id: d.keyOf(e), version: e.version! }))
            : (crossInstalled[req.extensionType] ?? [])
        const encontrado = lista.find(x => x.id === req.id)
        return Boolean(encontrado) && (encontrado!.version === req.minVersion || versionGreaterThan(encontrado!.version, req.minVersion))
    }

    /** The dependencies as text, for the tooltips: 'plugin log ≥0.5.0, sender email ≥0.1.0'. */
    const dependencyList = (deps: IExtensionRequirement[]): string =>
        deps.map(r => `${r.extensionType} ${r.id} ≥${r.minVersion}`).join(', ')

    /** What is missing before that entry can be installed, already worded for the tooltip. */
    const requirementsBlocking = (entry: TEntry): string | undefined => {
        const faltan = (entry.requires ?? []).filter(r => !requirementMet(r))
        return faltan.length === 0 ? undefined : `Requires: ${dependencyList(faltan)}`
    }

    const loadPluginSelector = async () => {
        const spec = d.pluginSelector
        if (!spec) return
        try {
            const [pl, sel] = await Promise.all([
                fetch(`${backendUrl}/core/plugins`, addGetAuthorization(accessString)).then(r => r.json() as Promise<IInstalledPluginRef[]>),
                spec.load()
            ])
            setPlugins(pl)
            setPluginSel(sel)
        }
        catch (err) { setError(`Failed to load plugins: ${err}`) }
    }

    const changePluginSel = async (entry: TInstalled, pluginIds: string[]) => {
        const spec = d.pluginSelector
        if (!spec) return
        const key = d.keyOf(entry)
        const anterior = pluginSel[key] ?? []
        setPluginSel(s => ({ ...s, [key]: pluginIds }))   // optimista: el desplegable responde al momento
        try {
            await spec.save(entry, pluginIds)
            setPluginSelError(e => { const { [key]: _quitado, ...resto } = e; return resto })
        }
        catch (err) {
            // It is undone: leaving the UI saying it is saved when the back end did not save it is worse
            // than the failure itself — whoever changed it would walk away believing the change is in place.
            setPluginSel(s => ({ ...s, [key]: anterior }))
            setPluginSelError(e => ({ ...e, [key]: `Could not save: ${err}` }))
        }
    }

    const pluginControl = (entry: TInstalled) => {
        const spec = d.pluginSelector
        if (!spec || plugins.length === 0) return undefined
        const key = d.keyOf(entry)
        return <PluginMultiSelect
            plugins={plugins}
            selected={pluginSel[key] ?? []}
            tooltip={spec.tooltip}
            emptyLabel={spec.emptyLabel ?? 'No plugin'}
            error={pluginSelError[key]}
            onChange={ids => changePluginSel(entry, ids)}
        />
    }

    useEffect(() => { loadInstalled(); fetchManifest(); loadPluginSelector() }, [])

    // ── catalogue grouped by key, versions from newest to oldest ───────────────
    const grouped = available.reduce((acc, e) => {
        const k = d.keyOf(e)
        ;(acc[k] ||= []).push(e)
        return acc
    }, {} as Record<string, TEntry[]>)
    Object.values(grouped).forEach(g => g.sort((a, b) => versionGreaterThan(a.version ?? '', b.version ?? '') ? -1 : 1))

    const selectedEntry = (key: string): TEntry => {
        const group = grouped[key]
        return group.find(e => e.version === selectedVersions[key]) ?? group[0]
    }

    const installedByKey = new Map(installed.map(e => [d.keyOf(e), e]))
    const isInstalled = (key: string) => installedByKey.has(key)
    const isDevInstalled = (key: string) => installedByKey.get(key)?.['installedFrom' as keyof TInstalled] === 'dev'

    /*
        Why something installed is NOT updated from the catalogue, already worded for the tooltip. It is
        not the defence —the back end decides— it is being able to say the reason instead of leaving a
        dead button.

        🔴 Only `dev` is left: it is governed by kwirth-dev.json and the catalogue has no say over it.

        A `bundled` one USED TO BE here too, and that was wrong: it travels inside the image, but it
        carries a version and the back end installs over it like over anything else. Blocking it meant
        that every login announced an update that could not be applied from the one place the notice
        sends you to — and the only way out was a new image. Now the image is a STARTING POINT, not a
        ceiling. What makes this safe is the other half, in the managers' `installBundled`: a bundled
        extension is reinstalled on start-up only when it is NEWER than what is installed, so an update
        survives the restart instead of being silently rolled back.
    */
    const notUpdatableReason = (installedFrom?: string): string | undefined => {
        switch (installedFrom) {
            case 'dev': return 'A dev version is loaded — change it in kwirth-dev.json'
            default: return undefined
        }
    }

    /*
        The update available for something installed, if there is one.

        The data was already here: the catalogue comes grouped by key and with the versions sorted
        newest to oldest, so comparing the first with the installed one is enough. There is no need to
        ask the back end anything nor to reuse the startup notice.
    */
    const updateFor = (entry: TInstalled): TEntry | undefined => {
        if (updateBlocked(entry)) return undefined
        const group = grouped[d.keyOf(entry)]
        if (!group?.length || !entry.version) return undefined
        const newest = group[0]
        return newest.version && versionGreaterThan(newest.version, entry.version) ? newest : undefined
    }

    /** Why something installed cannot be updated: its provenance, or whatever its type says. */
    const updateBlocked = (entry: TInstalled): string | undefined =>
        notUpdatableReason(d.toModel(entry).installedFrom) ?? d.updateBlockedReason?.(entry)

    /*
        The update button's tooltip, which is the only thing visible when it is disabled —which is
        almost always. An 'Up to date' when what is really happening is that the catalogue has not
        loaded yet, or that the extension is in none of them, would be a lie: they are three different
        situations and each one says so.
    */
    const updateTooltip = (entry: TInstalled, newer?: TEntry): string => {
        const blocked = updateBlocked(entry)
        if (blocked) return blocked
        if (newer) return `Update to v${newer.version}`
        if (loadingManifest) return 'Checking the catalog for a newer version…'
        if (!grouped[d.keyOf(entry)]?.length) return 'Not in any catalog — there is nothing to update from'
        return entry.version ? `Up to date (v${entry.version})` : 'No version information — cannot tell if there is an update'
    }

    const matches = (entry: TInstalled | TEntry, filter: string) => {
        if (!filter) return true
        const f = filter.toLowerCase()
        return d.keyOf(entry).toLowerCase().includes(f) || d.toModel(entry).name.toLowerCase().includes(f)
    }

    /*
        An entry's tags. Read with extensionTagsOf: a third party's manifest may carry anything, and only
        catalogue tags are painted or filtered by.

        Something installed with no tags of its own takes them from its catalogue entry. That covers what
        declares none by design —documentation inherits them from what it documents, a pack from the plugin
        it brings, and the manifest already carries them for both— and what was installed before tags
        existed.
    */
    const tagsOf = (entry: TInstalled | TEntry): EExtensionTag[] => {
        const own = extensionTagsOf(entry.tags)
        return own.length > 0 ? own : extensionTagsOf(grouped[d.keyOf(entry)]?.[0]?.tags)
    }

    // Every ticked tag must be there: 'ai' + 'kubernetes' is what uses AI on Kubernetes (PRD rule).
    const tagsMatch = (entry: TInstalled | TEntry, filter: EExtensionTag[]): boolean => {
        if (filter.length === 0) return true
        const tags = tagsOf(entry)
        return filter.every(t => tags.includes(t))
    }

    // Each filter offers only the tags its section USES: the other forty would each give an empty list.
    const catalogueTags = [...new Set(available.flatMap(e => extensionTagsOf(e.tags)))].sort()
    const installedTags = [...new Set(installed.flatMap(e => tagsOf(e)))].sort()

    // ── install / uninstall ─────────────────────────────────────────────────────
    /*
        `replaced` is what was installed before, when this is an UPDATE and not an installation.

        It is needed for the restart notice: `requiresRestart` has to be looked at on BOTH. If the
        version going away brought its express router, that router is still mounted even though the new
        one no longer declares any —hooking them up and unhooking them only happens at startup— and
        asking only the new one would wave through an update that leaves half of the old extension alive.
    */
    const afterInstall = async (meta: TInstalled, replaced?: TInstalled) => {
        await loadInstalled()
        d.onInstalled?.(meta)
        if (meta.requiresRestart || replaced?.requiresRestart)
            props.onRestartRequired?.(d.keyOf(meta), replaced ? ERestartAction.UPDATE : ERestartAction.INSTALL)
    }

    const postInstall = async (body: Record<string, unknown>): Promise<TInstalled> => {
        const res = await fetch(`${backendUrl}${d.endpoints.install}`, addPostAuthorization(accessString, JSON.stringify(body)))
        if (!res.ok) {
            const detail = await res.json().catch(() => ({}))
            throw new Error(detail?.error ?? `HTTP ${res.status}`)
        }
        return await res.json()
    }

    /*
        Installing and updating are the SAME operation, which is why there are not two paths: the back
        end replaces index, code and loaded module, and the only thing that changes is that permission
        has to be asked with `upgrade` in order to overwrite what is already there. Doing it with
        uninstall + install, which is what used to be required, takes the extension's configuration away.
    */
    const installFromCatalog = async (entry: TEntry, replaced?: TInstalled) => {
        const key = d.keyOf(entry)
        setError(undefined)
        const setter = replaced ? setUpdatingKeys : setInstallingKeys
        markBusy(setter, key, true)
        try {
            const body = { url: entry.url, marketplaceId: entry.marketplaceId, marketplaceLabel: entry.marketplaceLabel ?? PUBLIC_MARKETPLACE_LABEL, upgrade: Boolean(replaced) }
            await afterInstall(await postInstall(body), replaced)
        }
        catch (err) { setError(`Failed to ${replaced ? 'update' : 'install'} ${d.toModel(entry).name}: ${err}`) }
        finally {
            // only THIS key: clearing them all used to switch off a sibling install still in flight
            markBusy(setter, key, false)
        }
    }

    const installFromUrl = async () => {
        const url = customUrl.trim()
        if (!url) return
        setError(undefined)
        setInstallingCustom(true)
        try {
            await afterInstall(await postInstall({ url }))
            setCustomUrl('')
        }
        catch (err) { setError(`Failed to install ${d.noun.singular}: ${err}`) }
        finally { setInstallingCustom(false) }
    }

    const installFromFile = async (file: File) => {
        setError(undefined)
        setInstallingFile(true)
        try {
            const res = await fetch(`${backendUrl}${d.endpoints.upload}`, {
                method: 'POST',
                headers: { Authorization: accessString ? `Bearer ${accessString}` : '', 'Content-Type': 'application/octet-stream', 'X-Kwirth-App': 'true' },
                body: file
            })
            if (!res.ok) {
                const detail = await res.json().catch(() => ({}))
                throw new Error(detail?.error ?? `HTTP ${res.status}`)
            }
            await afterInstall(await res.json())
        }
        catch (err) { setError(`Failed to install ${d.noun.singular}: ${err}`) }
        finally {
            setInstallingFile(false)
            if (fileInputRef.current) fileInputRef.current.value = ''
        }
    }

    /*
        Uninstalling asks first, for every type. Where the type keeps an installation config, the box
        offers deleting it too — unticked, like Magnify's force when deleting a pod: the safe answer is
        the one you get by not thinking about it, and a kept config is back on a reinstall.
    */
    const confirmUninstall = (entry: TInstalled) => {
        const name = d.toModel(entry).name
        const deleteConfig = { on: false }
        const message = <Box>
            Are you sure you want to uninstall {d.noun.singular}<b> {name}</b>?
            {d.uninstallTooltip && <Typography variant='body2' sx={{ mt: 1 }}>{d.uninstallTooltip}.</Typography>}
            {/* On its own line: a FormControlLabel is inline-flex and would sit glued to the question */}
            {d.keepsConfig && <Box sx={{ mt: 1 }}>
                <FormControlLabel
                    label={<Typography variant='body2'>{d.extensionType === EExtensionType.PACK ? 'Also delete the configuration of its extensions' : 'Also delete its configuration'}</Typography>}
                    control={<Checkbox size='small' onChange={(e) => { deleteConfig.on = e.target.checked }} />} />
                <Typography
                    variant='caption'
                    sx={{
                        color: 'warning.main',
                        display: 'block'
                    }}>
                    Unticked, the configuration is kept and comes back on a reinstall. Deleting it cannot be undone: a reinstall would start from the defaults.
                </Typography>
            </Box>}
        </Box>
        setMsgBox(MsgBoxYesNo(`Uninstall ${name}`, message, setMsgBox, (a) => {
            if (a === MsgBoxButtons.Yes) uninstall(entry, deleteConfig.on)
        }))
    }

    const uninstall = async (entry: TInstalled, deleteConfig: boolean) => {
        const key = d.keyOf(entry)
        setError(undefined)
        markBusy(setUninstallingKeys, key, true)
        try {
            const url = d.endpoints.remove(entry)
            // only when asked: without the parameter the back end keeps the config
            const query = deleteConfig ? `${url.indexOf('?') < 0 ? '?' : '&'}deleteConfig=true` : ''
            const res = await fetch(`${backendUrl}${url}${query}`, addDeleteAuthorization(accessString))
            if (!res.ok) {
                const detail = await res.json().catch(() => ({}))
                throw new Error(detail?.error ?? `HTTP ${res.status}`)
            }
            d.onUninstalled?.(entry)
            await loadInstalled()
            // Removing it is not immediate either: what is hooked in at startup stays mounted until a restart.
            if (entry.requiresRestart) props.onRestartRequired?.(key, ERestartAction.UNINSTALL)
        }
        catch (err) { setError(`Failed to uninstall ${d.toModel(entry).name}: ${err}`) }
        finally { markBusy(setUninstallingKeys, key, false) }
    }

    // ── chips and actions per section ──────────────────────────────────────────
    const TypeIcon = d.icon

    const chipIcon = (icon?: EChipIcon): React.ReactElement | undefined => {
        switch (icon) {
            case EChipIcon.ACTIVE: return <CheckCircle />
            case EChipIcon.FILE: return <FolderOpen />
            case EChipIcon.TYPE: return <TypeIcon />
            default: return undefined
        }
    }

    const renderChip = (chip: IExtensionChip, key: string): React.ReactNode => {
        const el = <Chip key={key} label={chip.label} size='small' color={chip.color ?? 'default'}
            variant={chip.variant ?? 'filled'} icon={chipIcon(chip.icon)} sx={compactChip} />
        return chip.tooltip ? <Tooltip key={key} title={chip.tooltip}>{el}</Tooltip> : el
    }

    /*
        WHERE what is installed came from. The generic one puts it there for all eleven types: it was
        copied dialog by dialog —same table, same colours— and the only thing that changed was the
        'Kwirth' chip's icon, which is the type's own icon.

        A bare URL deliberately paints nothing: the truncated address filled the row without saying much,
        and the provenance icon's tooltip already gives it (MarketplaceSourceIcon).
    */
    const sourceChip = (installedFrom?: string): IExtensionChip | undefined => {
        if (!installedFrom) return undefined
        if (installedFrom === 'dev') return { label: 'dev', variant: 'outlined', color: 'warning' }
        if (installedFrom === 'bundled') return { label: 'bundled', variant: 'outlined' }
        if (installedFrom === 'local') return { label: 'Local file', variant: 'outlined', icon: EChipIcon.FILE }
        if (installedFrom.startsWith('pack:')) return { label: 'via pack', variant: 'outlined', color: 'secondary', tooltip: `Installed by pack '${installedFrom.slice(5)}'` }
        if (installedFrom.includes('github.com/kwirthmagnify')) return { label: 'Kwirth', variant: 'outlined', color: 'primary', icon: EChipIcon.TYPE }
        return undefined
    }

    /*
        The chips are split into two groups (see IExtensionViewProps): on the left WHERE it came from, on
        the right HOW it is. The status —'3 configs', 'enabled', 'active', 'installed'— travels right
        next to the buttons because it is what gets looked at just before pressing them.
    */
    const originChips = (entry: TInstalled): React.ReactNode[] => {
        const src = sourceChip(d.toModel(entry).installedFrom)
        return src ? [renderChip(src, 'src')] : []
    }

    const installedStatusChips = (entry: TInstalled): React.ReactNode[] => {
        const chips = [...(d.extraChips?.(entry, EManagerSection.INSTALLED) ?? [])]
        const n = d.configCount?.(entry)
        if (n !== undefined && n > 0) chips.push({ label: `${n} config${n > 1 ? 's' : ''}`, color: 'primary', variant: 'outlined' })
        return chips.map((c, i) => renderChip(c, `status-${i}`))
    }

    const availableStatusChips = (key: string, entry: TEntry): React.ReactNode[] => {
        const chips = [...(d.extraChips?.(entry, EManagerSection.AVAILABLE) ?? [])]
        // What it needs and what it takes advantage of, with the detail in the tooltip: the list does not
        // fit on the card, but without the number there is no way to know an extension drags others along.
        if (entry.requires?.length) chips.push({ label: `Requires ${entry.requires.length}`, variant: 'outlined', tooltip: `Requires: ${dependencyList(entry.requires)}` })
        if (entry.uses?.length) chips.push({ label: `Uses ${entry.uses.length}`, variant: 'outlined', tooltip: `Uses: ${dependencyList(entry.uses)}` })
        if (isDevInstalled(key)) chips.push({ label: 'dev active', variant: 'outlined', color: 'warning' })
        else if (isInstalled(key)) chips.push({ label: 'installed', color: 'success', icon: EChipIcon.ACTIVE })
        return chips.map((c, i) => renderChip(c, `status-${i}`))
    }

    const installedActions = (entry: TInstalled): IExtensionAction[] => {
        const actions = [...(d.actions?.(entry, EManagerSection.INSTALLED, pageUrl) ?? [])]
        /*
            Visible and disabled with the reason, never hidden: an extension with no configuration has
            to SAY it has none, not leave the gap where everybody else's gear would be.

            🔴 Also when the family has NO dialog at all. The condition used to be `if
            (d.renderConfigDialog)`, which contradicted the line above: a family without one lost its
            gear entirely and left exactly the gap this is written to avoid. It showed up the day the
            plugins' raw-JSON editor was removed — they kept `canConfigure`, with its reason, and the
            gear vanished anyway.
        */
        if (d.renderConfigDialog || d.canConfigure) {
            const verdict = d.canConfigure?.(entry) ?? { allowed: true }
            // Nothing to open is as good a reason to stay off as the extension refusing.
            const allowed = verdict.allowed && Boolean(d.renderConfigDialog)
            actions.push({
                icon: <Settings fontSize='small' />,
                tooltip: allowed ? 'Configure' : (verdict.reason ?? 'No configuration available'),
                disabled: !allowed,
                onClick: () => setConfiguring(entry)
            })
        }
        const key = d.keyOf(entry)
        const newer = updateFor(entry)
        /*
            Always visible and disabled with the reason, like the configure one: showing up only when
            there is a new version, the buttons would dance about between rows and the bin would end up
            exactly where the row above's update was.
        */
        actions.push({
            icon: updatingKeys.has(key) ? <CircularProgress size={16} /> : <Upgrade fontSize='small' />,
            tooltip: updateTooltip(entry, newer),
            disabled: !newer || updatingKeys.has(key),
            color: 'primary',
            onClick: () => { if (newer) installFromCatalog(newer, entry) }
        })

        const verdict = d.canUninstall(entry)
        actions.push({
            icon: uninstallingKeys.has(key) ? <CircularProgress size={16} /> : <Delete fontSize='small' />,
            tooltip: verdict.allowed ? (d.uninstallTooltip ?? 'Uninstall') : (verdict.reason ?? 'Cannot be uninstalled'),
            disabled: !verdict.allowed || uninstallingKeys.has(key),
            color: 'error',
            onClick: () => confirmUninstall(entry)
        })
        return actions
    }

    const availableActions = (key: string, entry: TEntry): IExtensionAction[] => {
        const blocked = requirementsBlocking(entry) ?? d.installBlockedReason?.(entry)
        const current = installedByKey.get(key)
        /*
            Updating also happens from here, and to a SPECIFIC version at that —the dropdown's— whereas
            the button in the installed section always goes to the newest. Not backwards: going back to
            an earlier version leaves the index saying one thing and the configuration meant for another.
        */
        const isUpgrade = Boolean(current && !updateBlocked(current)
            && current.version && entry.version && versionGreaterThan(entry.version, current.version))
        const already = Boolean(current) && !isUpgrade
        const busy = installingKeys.has(key) || updatingKeys.has(key)
        return [
            ...(d.actions?.(entry, EManagerSection.AVAILABLE, pageUrl) ?? []),
            {
                icon: busy ? <CircularProgress size={16} /> : isUpgrade ? <Upgrade fontSize='small' /> : <Download fontSize='small' />,
                // ⚠️ A DEV extension cannot be told to "uninstall first": it is not uninstalled, it is
                // removed from kwirth-dev.json. The generic advice sent the user to press a bin that is
                // disabled. ThemeManagerDialog carried this and the generic dialog inherits it on migration.
                tooltip: isDevInstalled(key) ? 'A dev version is already loaded'
                    : isUpgrade ? `Update to v${entry.version}`
                        : already ? (updateBlocked(current!)
                            ?? `Already installed (v${current?.version ?? '?'}) — pick a newer version to update`)
                            : blocked ?? 'Install',
                disabled: already || !!blocked || busy,
                color: 'primary',
                onClick: () => installFromCatalog(entry, isUpgrade ? current : undefined)
            }
        ]
    }

    const ViewToggle = () => (
        <Stack direction='row' spacing={0}>
            <Tooltip title='Card view'>
                <IconButton size='small' color={viewMode === 'card' ? 'primary' : 'default'} onClick={() => setViewMode('card')}><ViewModule fontSize='small' /></IconButton>
            </Tooltip>
            <Tooltip title='List view'>
                <IconButton size='small' color={viewMode === 'list' ? 'primary' : 'default'} onClick={() => setViewMode('list')}><ViewList fontSize='small' /></IconButton>
            </Tooltip>
        </Stack>
    )

    const cardGridSx = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1.5 }
    const listGridSx = {
        border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden',
        display: 'grid', gridTemplateColumns: EXTENSION_ROW_COLUMNS, columnGap: 1, alignItems: 'center', px: 1.5
    }
    const separator = (key: string) => <Box key={`${key}-sep`} sx={{ gridColumn: '1 / -1', borderBottom: 1, borderColor: 'divider', mx: -1.5 }} />

    // Alphabetical by the name the card paints, so an update (reload of the list) keeps every card in place.
    const byName = (a: TInstalled | TEntry, b: TInstalled | TEntry) => d.toModel(a).name.localeCompare(d.toModel(b).name, undefined, { sensitivity: 'base' })
    const shownInstalled = installed.filter(e => matches(e, installedFilter) && tagsMatch(e, installedTagFilter)).sort(byName)
    const shownKeys = Object.keys(grouped).filter(k => matches(grouped[k][0], availableFilter) && tagsMatch(grouped[k][0], tagFilter)).sort((a, b) => byName(grouped[a][0], grouped[b][0]))

    return (
        <>
            <Dialog open={true} ref={escapeRef} maxWidth={false} sx={{ '& .MuiDialog-paper': { width: '72vw', maxWidth: '72vw', height: '80vh' } }}>
                {d.helpSection
                    ? <DialogTitleHelp section={d.helpSection} docsUrl={docsUrl(backendUrl, 'core', 'kwirth')}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><TypeIcon fontSize='small' />{d.title}</Box>
                      </DialogTitleHelp>
                    : <DialogTitle><Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><TypeIcon fontSize='small' />{d.title}</Box></DialogTitle>
                }
                <DialogContent>
                    <Stack direction='column' spacing={2} sx={{ mt: 1 }}>

                        <Stack direction='row' spacing={1} sx={{
                            alignItems: 'center'
                        }}>
                            <Typography variant='subtitle2'>Installed {d.noun.plural}</Typography>
                            <TextField size='small' placeholder='Filter…' value={installedFilter} onChange={e => setInstalledFilter(e.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { style: { padding: '4px 8px', fontSize: '0.75rem' } } }} />
                            <TagFilter label='Filter installed by tags' options={installedTags} value={installedTagFilter} onChange={setInstalledTagFilter} />
                            <ViewToggle />
                        </Stack>

                        {shownInstalled.length === 0
                            ? <Typography variant='body2' sx={{
                            color: 'text.secondary'
                        }}>No {d.noun.plural} installed.</Typography>
                            : viewMode === 'card'
                                ? <Box sx={cardGridSx} data-testid='extensions-installed'>
                                    {shownInstalled.map(entry => (
                                        <ExtensionCard key={d.keyOf(entry)} model={d.toModel(entry)} fallbackIcon={<TypeIcon fontSize='small' />}
                                            chips={originChips(entry)} statusChips={installedStatusChips(entry)} inlineControl={pluginControl(entry)}
                                            actions={installedActions(entry)} tags={tagsOf(entry)} />
                                    ))}
                                  </Box>
                                : <Box sx={listGridSx} data-testid='extensions-installed'>
                                    {shownInstalled.flatMap((entry, i, arr) => {
                                        const key = d.keyOf(entry)
                                        return [
                                            ...extensionRowCells(key, { model: d.toModel(entry), fallbackIcon: <TypeIcon fontSize='small' />, chips: originChips(entry), statusChips: installedStatusChips(entry), inlineControl: pluginControl(entry), actions: installedActions(entry), tags: tagsOf(entry) }),
                                            ...(i < arr.length - 1 ? [separator(key)] : [])
                                        ]
                                    })}
                                  </Box>
                        }

                        <Typography variant='subtitle2' sx={{ pt: 1 }}>Install {d.noun.singular}</Typography>
                        <Stack direction='row' spacing={1} sx={{
                            alignItems: 'center'
                        }}>
                            <TextField size='small' fullWidth placeholder='https://...' value={customUrl} onChange={e => setCustomUrl(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') installFromUrl() }} />
                            <Tooltip title='Install from URL'>
                                <span>
                                    <IconButton size='small' aria-label='Install from URL' color='primary' disabled={installingCustom || !customUrl.trim()} onClick={installFromUrl}>
                                        {installingCustom ? <CircularProgress size={16} /> : <Download fontSize='small' />}
                                    </IconButton>
                                </span>
                            </Tooltip>
                            <Divider orientation='vertical' flexItem />
                            <input ref={fileInputRef} type='file' accept='.tgz,application/gzip' style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) installFromFile(f) }} />
                            <Tooltip title='Install from local file'>
                                <span>
                                    <Button variant='outlined' size='small' startIcon={installingFile ? <CircularProgress size={14} /> : <FolderOpen fontSize='small' />} disabled={installingFile} onClick={() => fileInputRef.current?.click()} sx={{ whiteSpace: 'nowrap' }}>
                                        {installingFile ? 'Installing…' : 'Browse…'}
                                    </Button>
                                </span>
                            </Tooltip>
                        </Stack>

                        <Stack
                            direction='row'
                            spacing={1}
                            sx={{
                                alignItems: 'center',
                                pt: 1
                            }}>
                            <Typography variant='subtitle2'>Available {d.noun.plural}</Typography>
                            <TextField size='small' placeholder='Filter…' value={availableFilter} onChange={e => setAvailableFilter(e.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { style: { padding: '4px 8px', fontSize: '0.75rem' } } }} />
                            <TagFilter label='Filter catalog by tags' options={catalogueTags} value={tagFilter} onChange={setTagFilter} />
                            <Tooltip title='Refresh catalog'>
                                <span>
                                    <IconButton size='small' aria-label='Refresh catalog' sx={{ width: 30, height: 30 }} onClick={() => fetchManifest(true)} disabled={loadingManifest}>
                                        {loadingManifest ? <CircularProgress size={16} /> : <Refresh fontSize='small' />}
                                    </IconButton>
                                </span>
                            </Tooltip>
                        </Stack>

                        {shownKeys.length === 0 && !loadingManifest
                            ? <Typography variant='body2' sx={{
                            color: 'text.secondary'
                        }}>No {d.noun.plural} available.</Typography>
                            : viewMode === 'card'
                                ? <Box sx={cardGridSx} data-testid='extensions-available'>
                                    {shownKeys.map(key => {
                                        const entry = selectedEntry(key)
                                        return (
                                            <ExtensionCard key={key} model={d.toModel(entry)} fallbackIcon={<TypeIcon fontSize='small' />}
                                                versions={grouped[key].map(e => e.version ?? '')}
                                                onVersionChange={v => setSelectedVersions(prev => ({ ...prev, [key]: v }))}
                                                statusChips={availableStatusChips(key, entry)} actions={availableActions(key, entry)} tags={tagsOf(entry)} />
                                        )
                                    })}
                                  </Box>
                                : <Box sx={listGridSx} data-testid='extensions-available'>
                                    {shownKeys.flatMap((key, i, arr) => {
                                        const entry = selectedEntry(key)
                                        return [
                                            ...extensionRowCells(key, {
                                                model: d.toModel(entry), fallbackIcon: <TypeIcon fontSize='small' />,
                                                versions: grouped[key].map(e => e.version ?? ''),
                                                onVersionChange: v => setSelectedVersions(prev => ({ ...prev, [key]: v })),
                                                statusChips: availableStatusChips(key, entry), actions: availableActions(key, entry),
                                                tags: tagsOf(entry)
                                            }),
                                            ...(i < arr.length - 1 ? [separator(key)] : [])
                                        ]
                                    })}
                                  </Box>
                        }

                    </Stack>
                </DialogContent>
                {error && <Box sx={{ px: 3, pb: 1 }}><Typography variant='caption' color='error'>{error}</Typography></Box>}
                <DialogActions>
                    <Button variant='outlined' onClick={props.onClose}>CLOSE</Button>
                </DialogActions>
            </Dialog>

            {/* El diálogo de configuracion es del TIPO, no del generico: siete tipos lo resuelven de siete
                maneras distintas (JSON libre, schema, CRUD con nombre, localStorage…). Va como hermano y no
                anidado dentro del Dialog principal. */}
            {configuring && d.renderConfigDialog?.(configuring, () => { setConfiguring(undefined); loadInstalled() })}
            {msgBox}
        </>
    );
}

export { ExtensionManagerDialog }
export type { IInstalledPluginRef }
