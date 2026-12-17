/** Which credential the tab enters the other Kwirth with. Never string literals. */
export enum ERemoteCredential {
    CLUSTER = 'cluster',     // the cluster entry's own credential
    USER = 'user'            // a sign-in made in the start dialog
}

/** channelObject.config: kept with the tab (Last tabs). Never the password, never the key. */
export interface IRemoteConfig {
    credential: ERemoteCredential
    user?: string            // with USER: who signs in
}
