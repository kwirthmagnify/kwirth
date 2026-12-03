import { IChannel, IBackChannelObject } from '@kwirthmagnify/kwirth-common-back'
import { ClusterInfo } from '../model/ClusterInfo'
import { componentLogger, ELogComponent } from '../tools/Logging'

export { IChannel }

export type TChannelConstructor = (new (clusterInfo:ClusterInfo, backChannelObject:IBackChannelObject) => IChannel)|undefined

/*
    The very same 'backChannelObject' is lent to EVERY channel, so when one of them writes to the log
    the core cannot tell which one spoke: the line read '[channel] [INFO] <message>' and you were left
    guessing. That is why each plugin invented a prefix of its own — '[excubitor]', '[AGORA-INFRA]',
    '[situs 94pf58]' — each in its own shape, while the ones that did not bother stayed anonymous
    forever.

    Here every channel gets ITS object, with the id put in front by the core. Whatever a plugin wants
    to add after that — its subsystem, its instance — still works and reads behind the id.

    The prefix is not repeated when the message already opens with exactly the channel id (componentLogger
    sees to it): some plugins have been writing it by hand for a long time, and '[excubitor] [excubitor] ...'
    helps nobody.

    Such a message used to go to the SHARED logger to avoid the repetition, and that one writes with no id:
    the per-channel level ('chan:agora' at trace) never reached it, and Agora —which opens every line with
    '[agora]'— stayed mute at trace (QA, 2026-12-03). Every line goes through the channel's own logger now.
*/
const withChannelId = (backChannelObject: IBackChannelObject, channelId: string): IBackChannelObject => {
    const log = componentLogger(ELogComponent.CHANNEL, channelId)
    return {
        ...backChannelObject,
        logInfo: (message: unknown) => log.info(message),
        logTrace: (message: unknown) => log.trace(message),
        logWarning: (message: unknown) => log.warning(message),
        logError: (message: unknown) => log.error(message)
    }
}

export const createChannelInstance = (channelConstructor:TChannelConstructor, clusterInfo: ClusterInfo, backChannelObject:IBackChannelObject, channelId?: string): IChannel | null => {
    if (!channelConstructor) throw  new Error('Error: channelConstructor is empty')
    return new channelConstructor(clusterInfo, channelId ? withChannelId(backChannelObject, channelId) : backChannelObject)
}
