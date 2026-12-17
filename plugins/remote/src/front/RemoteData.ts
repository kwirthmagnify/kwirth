export interface IRemoteData {
    started: boolean
    accessString?: string    // the key the sign-in of the start dialog returned: in memory only
    userName?: string        // who signed in
    refusal?: string         // why it cannot be opened in this tab, found when starting
}

export class RemoteData implements IRemoteData {
    started = false
    accessString?: string
    userName?: string
    refusal?: string
}
