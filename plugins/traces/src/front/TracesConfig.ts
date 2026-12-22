import { ITracesInstanceConfig } from '../common/TracesTypes'

export interface ITracesConfig {
}

export class TracesConfig implements ITracesConfig {
}

export class TracesInstanceConfig implements ITracesInstanceConfig {
    services: string[] = []
}
