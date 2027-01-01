import type { LexaApi } from '../shared/ipc'

declare global {
  interface Window {
    lexa: LexaApi
  }
}

export {}
