import React, { useMemo, useState } from 'react'
import { SortableHeaderCell } from './SortableHeaderCell'
import { filterRows } from './TableToolbar'

/*
    How two values of a column compare when a table sorts by it: an absent value (undefined, null) goes first,
    numbers as numbers, booleans false before true, the rest as text (localeCompare).
*/
export const compareTableValues = (va: unknown, vb: unknown): number => {
    if (va === undefined || va === null) return vb === undefined || vb === null ? 0 : -1
    if (vb === undefined || vb === null) return 1
    if (typeof va === 'number' && typeof vb === 'number') return va - vb
    if (typeof va === 'boolean' && typeof vb === 'boolean') return Number(va) - Number(vb)
    return String(va).localeCompare(String(vb))
}

/*
    One way for every table to be the standard one (TableToolbar + SortableHeaderCell): the text filter, the sort
    by any column (front side) and the widths the user drags. The owner draws the toolbar and the rows; this keeps
    their state, so that no table sorts or filters its own way (0.5.96).

    - `texts`: what of a row the filter searches: what its cells SHOW (labels, not enum values).
    - `initialWidths`: the starting width of each column; leave ONE out, the one that takes the rest.
    - `testIdPrefix`: each header cell is `<prefix>-col-<column>`.
    - `sortValue`: what a column sorts by, when it is not the field itself (a label, a ratio…). See
      compareTableValues for how values compare.
    - `initialDir`: the direction of the first sort; a click on another column always starts ascending.

    It gives back `shown` (the rows filtered and sorted), `header(column, label, align?)` (the header cell of a
    column), and `filter` / `setFilter` for the TableToolbar.
*/
export const useStandardTable = <T,>(
    rows: T[],
    texts: (row: T) => Array<string | undefined>,
    initialSort: keyof T,
    initialWidths: Partial<Record<keyof T, number>>,
    testIdPrefix: string,
    sortValue?: (row: T, column: keyof T) => unknown,
    initialDir: 'asc' | 'desc' = 'asc'
) => {
    const [filter, setFilter] = useState('')
    const [sort, setSort] = useState<keyof T>(initialSort)
    const [dir, setDir] = useState<'asc' | 'desc'>(initialDir)
    const [widths, setWidths] = useState<Partial<Record<keyof T, number>>>(initialWidths)

    const shown = useMemo(() => {
        const valueOf = (r: T): unknown => sortValue ? sortValue(r, sort) : r[sort]
        return [...filterRows(rows, filter, texts)].sort((a, b) => {
            const cmp = compareTableValues(valueOf(a), valueOf(b))
            return dir === 'asc' ? cmp : -cmp
        })
    // texts and sortValue are pure functions of the row: the rows, the filter and the sort are what change the result
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, filter, sort, dir])

    const header = (column: keyof T, label: string, align?: 'left' | 'right') => (
        <SortableHeaderCell label={label} active={sort === column} direction={dir} align={align} testId={`${testIdPrefix}-col-${String(column)}`}
            onSort={() => { if (sort === column) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setSort(column); setDir('asc') } }}
            width={widths[column]} onResize={w => setWidths({ ...widths, [column]: w })} />
    )

    return { shown, header, filter, setFilter }
}
