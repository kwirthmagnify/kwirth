import React, { FC } from 'react'
import { EChannelRefreshAction, IChannel, IChannelMessageAction, IChannelObject, IChannelRequirements, IContentProps, ISetupProps, ENotifyLevel } from '@kwirthmagnify/kwirth-common-front'
import { IInstanceMessage, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, ISignalMessage, ESignalMessageEvent, EInstanceConfigScope, EInstanceConfigView } from '@kwirthmagnify/kwirth-common'
import { LogIcon, LogSetup } from './LogSetup'
import { LogData, ILogLine, ILogData } from './LogData'
import { ILogConfig, LogInstanceConfig, LogConfig, externalInstanceConfig } from './LogConfig'
import { ELogSortOrder, ILogMessage } from './LogTypes'
import { ELogSource, ILogExportInfo } from '../common/LogTypes'
import { LogTabContent } from './LogTabContent'

export class LogChannel implements IChannel {
    private setupVisible = false
    SetupDialog: FC<ISetupProps> = LogSetup
    TabContent: FC<IContentProps> = LogTabContent
    channelId = 'log'

    requirements: IChannelRequirements = {
        accessString: false, clusterUrl: true, clusterInfo: false, exit: false,     // clusterUrl: Settings' endpoint when the back is not a pod, and the help
        frontChannels: false, metrics: false, notifier: true, notifications: true,
        setup: true, settings: false, palette: false, userSettings: false, webSocket: false, backChannels: false,
    }

    getScope() { return EInstanceConfigScope.VIEW }
    getChannelIcon(): JSX.Element { return LogIcon }
    getSetupVisibility(): boolean { return this.setupVisible }
    setSetupVisibility(visibility: boolean): void { this.setupVisible = visibility }

    processChannelMessage(channelObject: IChannelObject, wsEvent: MessageEvent): IChannelMessageAction {
        let action = EChannelRefreshAction.NONE
        let logData: ILogData = channelObject.data
        let logConfig: ILogConfig = channelObject.config

        const getMsgEpoch = (line: ILogLine) => (new Date(line.text.split(' ')[0])).getTime()

        let logMessage: ILogMessage = JSON.parse(wsEvent.data)

        // One whole line into the tab: the sort order and the limits, the same for stdout and OTLP lines.
        const addLine = (logLine: ILogLine, bufferName: string): void => {
            if (logConfig.startDiagnostics) {
                if (logData.messages.length < logConfig.maxMessages) {
                    let cnt = logData.counters.get(bufferName)
                    if (!cnt) { logData.counters.set(bufferName, 0); cnt = 0 }
                    if (cnt < logConfig.maxPerPodMessages) {
                        switch (logConfig.sortOrder) {
                            case ELogSortOrder.POD: {
                                let podIndex = logData.messages.findLastIndex(m => m.container === logLine.container && m.pod === logLine.pod && m.namespace === logLine.namespace)
                                logData.messages.splice(podIndex + 1, 0, logLine)
                                break
                            }
                            case ELogSortOrder.TIME: {
                                const epoch = getMsgEpoch(logLine)
                                if (isNaN(epoch)) {
                                    logData.messages.push(logLine)
                                }
                                else {
                                    let timeIndex = logData.messages.findLastIndex(m => getMsgEpoch(m) <= epoch)
                                    logData.messages.splice(timeIndex + 1, 0, logLine)
                                }
                                break
                            }
                            default: logData.messages.push(logLine)
                        }
                        logData.counters.set(bufferName, ++cnt)
                    } else {
                        let txt = 'Max messages reached for ' + bufferName
                        if (!logData.messages.some(m => m.text === txt)) logData.messages.push({ ...logLine, text: txt })
                    }
                    if ([...logData.counters.values()].reduce((prev, acc) => prev + acc, 0) > logConfig.maxMessages) action = EChannelRefreshAction.STOP
                } else {
                    action = EChannelRefreshAction.STOP
                }
            } else {
                logData.messages.push(logLine)
                if (logData.messages.length > logConfig.maxMessages) logData.messages.splice(0, logData.messages.length - logConfig.maxMessages)
            }
        }

        switch (logMessage.type) {
            case EInstanceMessageType.DATA: {
                action = EChannelRefreshAction.REFRESH
                let bufferName = logMessage.namespace + '/' + logMessage.pod + '/' + logMessage.container
                /*
                    An OTLP line is already one whole line: it must NOT go through the buffer, which glues the chunks of
                    the container's stdout until a line break, or it would stick to half a line of stdout.
                */
                if (logMessage.source === ELogSource.OTLP) {
                    addLine({
                        text: logMessage.text, namespace: logMessage.namespace, pod: logMessage.pod, container: logMessage.container, type: logMessage.type,
                        source: logMessage.source, severity: logMessage.severity, traceId: logMessage.traceId, spanId: logMessage.spanId, attributes: logMessage.attributes
                    }, bufferName)
                    break
                }
                let text = logMessage.text
                if (logData.buffers.get(bufferName)) {
                    text = logData.buffers.get(bufferName) + text
                    logData.buffers.set(bufferName, '')
                }
                if (!text.endsWith('\n')) {
                    let i = text.lastIndexOf('\n')
                    logData.buffers.set(bufferName, text.substring(i))
                    text = text.substring(0, i)
                }
                for (let line of text.split('\n')) {
                    if (line.trim() === '') continue
                    addLine({ text: line, namespace: logMessage.namespace, pod: logMessage.pod, container: logMessage.container, controller: logMessage.controller, type: logMessage.type }, bufferName)
                }
                break
            }
            case EInstanceMessageType.SIGNAL: {
                let instanceMessage: IInstanceMessage = JSON.parse(wsEvent.data)
                if (instanceMessage.flow === EInstanceMessageFlow.RESPONSE && instanceMessage.action === EInstanceMessageAction.START) {
                    if (instanceMessage.instance !== '') {
                        channelObject.instanceId = instanceMessage.instance
                        // the back's own START carries where to export (Settings); the core's 'accepted' one, nothing
                        const exportInfo = (JSON.parse(wsEvent.data) as ISignalMessage).data as ILogExportInfo | undefined
                        if (exportInfo) logData.exportInfo = exportInfo
                    }
                    else {
                        let signalMessage: ISignalMessage = JSON.parse(wsEvent.data)
                        channelObject.notify?.('log', ENotifyLevel.ERROR, signalMessage.text || signalMessage.event || '')
                    }
                } else if (instanceMessage.flow === EInstanceMessageFlow.RESPONSE && instanceMessage.action === EInstanceMessageAction.RECONNECT) {
                    let signalMessage: ISignalMessage = JSON.parse(wsEvent.data)
                    logData.messages.push({ text: signalMessage.text || '', namespace: '', pod: '', container: '', type: EInstanceMessageType.DATA })
                } else {
                    /*
                        With Kubernetes off the START still carries the selected resources (the core asks for them), so
                        the core still tells each container it adds or deletes: a Kubernetes notice nobody asked for.
                        Told apart by the signal's event, not by its text.
                    */
                    const event = (JSON.parse(wsEvent.data) as ISignalMessage).event
                    const containerNotice = event === ESignalMessageEvent.ADD || event === ESignalMessageEvent.DELETE
                    if (containerNotice && (channelObject.instanceConfig as LogInstanceConfig | undefined)?.kubernetes === false) break
                    logData.messages.push(logMessage)
                    action = EChannelRefreshAction.REFRESH
                }
                break
            }
            default:
                console.log('[log] Invalid message type', logMessage)
        }
        return { action }
    }

    async initChannel(channelObject: IChannelObject): Promise<boolean> {
        channelObject.instanceConfig = new LogInstanceConfig()
        channelObject.config = new LogConfig()
        channelObject.data = new LogData()
        return false
    }

    startChannel(channelObject: IChannelObject): boolean {
        let logInstanceConfig: LogInstanceConfig = channelObject.instanceConfig
        const logConfig: LogConfig = channelObject.config
        const logData: ILogData = channelObject.data
        logData.paused = false
        logData.started = true
        // rebuilt field by field: otlp and kubernetes have to be carried here too, or the back would never see the switches
        const otlp = logInstanceConfig.otlp !== false
        const kubernetes = logInstanceConfig.kubernetes !== false
        if (logConfig.startDiagnostics && kubernetes) {
            logInstanceConfig = { fromStart: true, previous: logInstanceConfig.previous, timestamp: logInstanceConfig.timestamp, otlp, kubernetes }
        } else {
            logInstanceConfig = { fromStart: false, previous: logInstanceConfig.previous, timestamp: logInstanceConfig.timestamp, otlp, kubernetes, ...(!logInstanceConfig.fromStart ? { startTime: logInstanceConfig.startTime } : {}) }
        }
        logData.messages = []
        channelObject.instanceConfig = logInstanceConfig
        return true
    }

    pauseChannel(channelObject: IChannelObject): boolean { (channelObject.data as ILogData).paused = true; return false }
    continueChannel(channelObject: IChannelObject): boolean { (channelObject.data as ILogData).paused = false; return true }

    stopChannel(channelObject: IChannelObject): boolean {
        const logData: ILogData = channelObject.data
        if (logData.started) logData.messages.push({ text: '=========================================================================', type: EInstanceMessageType.DATA, namespace: '', pod: '', container: '' })
        logData.started = false
        logData.paused = false
        return true
    }

    socketDisconnected(channelObject: IChannelObject): boolean {
        const logData: ILogData = channelObject.data
        logData.messages.push({ type: EInstanceMessageType.DATA, text: '*** Lost connection ***', namespace: '', pod: '', container: '' })
        return true
    }

    socketReconnect(_channelObject: IChannelObject): boolean { return false }

    // What an embedder (Magnify) needs to run log inside its own view: without OTLP (see externalInstanceConfig)
    prepareExternalChannel(_view: EInstanceConfigView, _selectedResources: any[], _container: string): { data: any; config: any; instanceConfig: any; formConfig: any } {
        return {
            data: new LogData(),
            config: new LogConfig(),
            instanceConfig: externalInstanceConfig(),
            formConfig: {}
        }
    }
}
