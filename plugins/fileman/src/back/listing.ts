/** One line of `ls -l`, as parse-listing returns it. `type`: 0 file, 1 directory, 2 symbolic link, 3 anything else. */
export interface IDirectoryEntry {
    name: string
    type: number
    time: number
    size: string
    target?: string
    owner: string
    group: string
    userPermissions: { read: boolean, write: boolean, exec: boolean }
    groupPermissions: { read: boolean, write: boolean, exec: boolean }
    otherPermissions: { read: boolean, write: boolean, exec: boolean }
}

export const LINK_TYPE = 2

/*
    A symbolic link is shown and handled as what it points to: `/etc/os-release` is a file to view and edit, `/bin` a
    folder to open. `ls -l` only says it is a link, so `followed` is the same folder listed with `ls -lL`, where each
    link carries the type, size and date of its target.

    A link that is not in `followed` is broken: it stays as a link (type 2), which nothing can open.
*/
export const resolveLinks = (entries: IDirectoryEntry[], followed: IDirectoryEntry[]): IDirectoryEntry[] => {
    return entries.map(entry => {
        if (entry.type !== LINK_TYPE) return entry
        const end = followed.find(f => f.name === entry.name && f.type !== LINK_TYPE)
        return end ? { ...entry, type: end.type, size: end.size, time: end.time } : entry
    })
}
