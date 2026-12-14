import React, { useState } from 'react'
import { SxProps, Theme } from '@mui/material'
import { SortableHeaderCell } from './SortableHeaderCell'
import { filterRows } from './TableToolbar'

/*
    How two values of a column compare when a table sorts by it: an absent value (undefined, null) goes first,
    numbers as numbers, booleans false before true, the rest as text in natural order (localeCompare with numeric:
    'pod-9' before 'pod-10') (0.5.97).
*/
export const compareTableValues = (va: unknown, vb: unknown): number => {
    if (va === undefined || va === null) return vb === undefined || vb === null ? 0 : -1
    if (vb === undefined || vb === null) return 1
    if (typeof va === 'number' && typeof vb === 'number') return va - vb
    if (typeof va === 'boolean' && typeof vb === 'boolean') return Number(va) - Number(vb)
    return String(va).localeCompare(String(vb), undefined, { numeric: true })
}

/*
    What useStandardTable gives back: the rows to draw, the header cell of a column, and the filter of the TableToolbar.
    `header`'s `help` and `sx` go as they are to SortableHeaderCell: the help icon after the label, and the cell's
    style (0.5.98).
*/
export interface IStandardTable<T, C> {
    shown: T[]
    header: (column: C, label: string, align?: 'left' | 'right', help?: React.ReactNode, sx?: SxProps<Theme>) => JSX.Element
    filter: string
    setFilter: (filter: string) => void
}

/*
    One way for every table to be the standard one (TableToolbar + SortableHeaderCell): the text filter, the sort
    by any column (front side) and the widths the user drags. The owner draws the toolbar and the rows; this keeps
    their state, so that no table sorts or filters its own way (0.5.96).

    - `texts`: what of a row the filter searches: what its cells SHOW (labels, not enum values).
    - `initialSort`: the column the table starts sorted by.
    - `initialWidths`: the starting width of each column; leave ONE out, the one that takes the rest.
    - `testIdPrefix`: each header cell is `<prefix>-col-<column>`.
    - `sortValue`: what a column sorts by. See compareTableValues for how values compare.
    - `initialDir`: the direction of the first sort; a click on another column always starts ascending.

    Two ways to name the columns:
    - by the row's own fields (`keyof T`): `sortValue` is optional, a column sorts by its field unless it says otherwise;
    - by a set of their own (an enum: a column that is no field, as a total or a label) (0.5.97): `sortValue` is
      required, it is the only way to know what such a column holds.
*/
export function useStandardTable<T>(
    rows: T[],
    texts: (row: T) => Array<string | undefined>,
    initialSort: keyof T,
    initialWidths: Partial<Record<keyof T, number>>,
    testIdPrefix: string,
    sortValue?: (row: T, column: keyof T) => unknown,
    initialDir?: 'asc' | 'desc'
): IStandardTable<T, keyof T>
export function useStandardTable<T, C extends string>(
    rows: T[],
    texts: (row: T) => Array<string | undefined>,
    initialSort: C,
    initialWidths: Partial<Record<C, number>>,
    testIdPrefix: string,
    sortValue: (row: T, column: C) => unknown,
    initialDir?: 'asc' | 'desc'
): IStandardTable<T, C>
export function useStandardTable<T, C extends PropertyKey>(
    rows: T[],
    texts: (row: T) => Array<string | undefined>,
    initialSort: C,
    initialWidths: Partial<Record<C, number>>,
    testIdPrefix: string,
    sortValue?: (row: T, column: C) => unknown,
    initialDir: 'asc' | 'desc' = 'asc'
): IStandardTable<T, C> {
    const [filter, setFilter] = useState('')
    const [sort, setSort] = useState<C>(initialSort)
    const [dir, setDir] = useState<'asc' | 'desc'>(initialDir)
    const [widths, setWidths] = useState<Partial<Record<C, number>>>(initialWidths)

    /*
        Sorted on every render, never memoized (0.5.99): what a column shows (a user's name, a ping, a label) may come
        from other data than the row, and a memo on the rows would keep an old order when only that data changes.
        A table of a console is a few hundred rows: sorting them costs nothing.
    */
    // without sortValue the columns are the row's own fields (the first signature): the field is the value
    const valueOf = (r: T): unknown => sortValue ? sortValue(r, sort) : (r as unknown as Record<C, unknown>)[sort]
    const shown = [...filterRows(rows, filter, texts)].sort((a, b) => {
        const cmp = compareTableValues(valueOf(a), valueOf(b))
        return dir === 'asc' ? cmp : -cmp
    })

    const header = (column: C, label: string, align?: 'left' | 'right', help?: React.ReactNode, sx?: SxProps<Theme>) => (
        <SortableHeaderCell label={label} active={sort === column} direction={dir} align={align} testId={`${testIdPrefix}-col-${String(column)}`} help={help} sx={sx}
            onSort={() => { if (sort === column) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setSort(column); setDir('asc') } }}
            width={widths[column]} onResize={w => setWidths({ ...widths, [column]: w })} />
    )

    return { shown, header, filter, setFilter }
}
