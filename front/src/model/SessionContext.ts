import { createContext } from 'react'
import { IUser } from '@kwirthmagnify/kwirth-common'

export type SessionContextType = {
    user: IUser|undefined
    logged: boolean
    accessString: string
    backendUrl: string
    pageUrl: string     // the Kwirth's own address, for its pages opened in another browser tab: backendUrl, unless embedded through a route
}

export const SessionContext = createContext<SessionContextType|null>(null)