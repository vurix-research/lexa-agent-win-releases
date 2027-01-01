/**
 * Teclado global: uiohook-napi en Windows; stub en Linux (dev / CI).
 * Interfaz Teclado para modo mantenido y alternado + Esc.
 * No importa `electron` en el top-level para que los unit tests corran sin binario.
 */

export type TeclaEvento = {
  tipo: 'down' | 'up' | 'tap'
  codigo: string
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
  meta?: boolean
}

export type TecladoHandlers = {
  onDictadoDown?: () => void
  onDictadoUp?: () => void
  onDictadoTap?: () => void
  /** F12 mantenido: keydown. */
  onOrdenDown?: () => void
  /** F12 mantenido: keyup → procesar. */
  onOrdenUp?: () => void
  /** F12 tap / globalShortcut (sin keyup). */
  onOrdenTap?: () => void
  /** @deprecated preferí onOrdenDown/Up/Tap */
  onOrden?: () => void
  onEsc?: () => void
}

/** Espera antes de empezar a dictar (evita disparar con atajos como Ctrl+C). */
export const ESPERA_DICTADO_MS = 250

export type ModoDictado = 'mantenido' | 'alternado'

export interface Teclado {
  readonly modo: ModoDictado
  readonly stub: boolean
  start(handlers: TecladoHandlers): Promise<void>
  stop(): Promise<void>
  setModo(modo: ModoDictado): void
  /** Solo Windows real: simula Ctrl+V. Stub no-op / log. */
  keyTapCtrlV(): Promise<boolean>
}

type UiohookLike = {
  uIOhook: {
    on: (ev: string, cb: (e: { keycode: number; ctrlKey?: boolean }) => void) => void
    start: () => void
    stop: () => void
    keyTap: (key: number, modifiers?: number[]) => void
    keyToggle: (key: number, type: 'down' | 'up') => void
  }
  UiohookKey: Record<string, number>
}

async function tryLoadUiohook(): Promise<UiohookLike | null> {
  if (process.platform !== 'win32') return null
  try {
    return (await import('uiohook-napi')) as unknown as UiohookLike
  } catch {
    return null
  }
}

async function tryGlobalShortcut(): Promise<{
  register: (acc: string, cb: () => void) => boolean
  unregister: (acc: string) => void
} | null> {
  try {
    const electron = await import('electron')
    return electron.globalShortcut
  } catch {
    return null
  }
}

export class TecladoStub implements Teclado {
  stub = true
  modo: ModoDictado = 'mantenido'
  private handlers: TecladoHandlers = {}
  private escRegistered = false
  private f12Registered = false

  setModo(modo: ModoDictado): void {
    this.modo = modo
  }

  async start(handlers: TecladoHandlers): Promise<void> {
    this.handlers = handlers
    const gs = await tryGlobalShortcut()
    if (!gs) return
    try {
      if (!this.escRegistered) {
        gs.register('Escape', () => this.handlers.onEsc?.())
        this.escRegistered = true
      }
      if (!this.f12Registered) {
        // globalShortcut no da keyup: F12 = tap (toggle grabar/procesar).
        gs.register('F12', () => {
          this.handlers.onOrdenTap?.()
          this.handlers.onOrden?.()
        })
        this.f12Registered = true
      }
    } catch {
      /* sin display / tests */
    }
  }

  async stop(): Promise<void> {
    const gs = await tryGlobalShortcut()
    try {
      if (this.escRegistered) gs?.unregister('Escape')
      if (this.f12Registered) gs?.unregister('F12')
    } catch {
      /* ignore */
    }
    this.escRegistered = false
    this.f12Registered = false
    this.handlers = {}
  }

  async keyTapCtrlV(): Promise<boolean> {
    console.info('[teclas:stub] keyTapCtrlV (no-op en Linux)')
    return false
  }

  /** Para tests / smoke: simular eventos. */
  simular(ev: TeclaEvento): void {
    if (ev.codigo === 'Escape' || ev.codigo === 'Esc') {
      this.handlers.onEsc?.()
      return
    }
    if (ev.codigo === 'F12') {
      if (ev.tipo === 'down') {
        this.handlers.onOrdenDown?.()
        return
      }
      if (ev.tipo === 'up') {
        this.handlers.onOrdenUp?.()
        return
      }
      if (ev.tipo === 'tap') {
        this.handlers.onOrdenTap?.()
        this.handlers.onOrden?.()
      }
      return
    }
    if (ev.codigo === 'Dictado') {
      if (ev.tipo === 'down') this.handlers.onDictadoDown?.()
      if (ev.tipo === 'up') this.handlers.onDictadoUp?.()
      if (ev.tipo === 'tap') this.handlers.onDictadoTap?.()
    }
  }
}

export class TecladoUiohook implements Teclado {
  stub = false
  modo: ModoDictado = 'mantenido'
  private mod: UiohookLike
  private handlers: TecladoHandlers = {}
  private holding = false
  private altOn = false
  private ordenHolding = false
  private teclaAbajo = false
  private escPropio = false
  private pendiente: ReturnType<typeof setTimeout> | null = null

  constructor(mod: UiohookLike) {
    this.mod = mod
  }

  setModo(modo: ModoDictado): void {
    this.modo = modo
  }

  async start(handlers: TecladoHandlers): Promise<void> {
    this.handlers = handlers
    const { uIOhook, UiohookKey } = this.mod
    // Ctrl derecho: casi todos los teclados lo tienen. Para que Ctrl+C etc. no
    // disparen el dictado, se espera un instante y cualquier otra tecla lo cancela.
    const dictadoKey = UiohookKey.CtrlRight ?? UiohookKey.F9
    const esc = UiohookKey.Escape
    const f12 = UiohookKey.F12

    uIOhook.on('keydown', (e) => {
      if (e.keycode === esc) {
        if (this.escPropio) return
        const conCtrl = this.teclaAbajo
        this.handlers.onEsc?.()
        if (conCtrl && esc != null && dictadoKey != null) this.cerrarInicio(dictadoKey, esc)
        return
      }
      if (e.keycode === f12) {
        if (!this.ordenHolding) {
          this.ordenHolding = true
          this.handlers.onOrdenDown?.()
          this.handlers.onOrden?.()
        }
        return
      }
      if (e.keycode === dictadoKey) {
        if (this.pendiente || this.holding) return
        this.teclaAbajo = true
        this.pendiente = setTimeout(() => {
          this.pendiente = null
          if (!this.teclaAbajo) return
          if (this.modo === 'mantenido') {
            this.holding = true
            this.handlers.onDictadoDown?.()
          } else {
            this.altOn = !this.altOn
            this.handlers.onDictadoTap?.()
          }
        }, ESPERA_DICTADO_MS)
        return
      }
      // Otra tecla con la de dictado apretada: era un atajo, no dictado.
      if (this.pendiente) {
        clearTimeout(this.pendiente)
        this.pendiente = null
      }
    })
    uIOhook.on('keyup', (e) => {
      if (e.keycode === f12 && this.ordenHolding) {
        this.ordenHolding = false
        this.handlers.onOrdenUp?.()
      }
      if (e.keycode === dictadoKey) {
        this.teclaAbajo = false
        if (this.pendiente) {
          clearTimeout(this.pendiente)
          this.pendiente = null
        }
        if (this.modo === 'mantenido' && this.holding) {
          this.holding = false
          this.handlers.onDictadoUp?.()
        }
      }
    })
    uIOhook.start()
  }

  /**
   * Ctrl derecho + Esc es Ctrl+Esc: Windows abre el menú Inicio y el hook no puede
   * bloquearlo. Se suelta Ctrl y se manda otro Esc (sin Ctrl) para cerrarlo.
   */
  private cerrarInicio(ctrl: number, esc: number): void {
    setTimeout(() => {
      try {
        const { uIOhook } = this.mod
        this.escPropio = true
        uIOhook.keyToggle(ctrl, 'up')
        uIOhook.keyTap(esc)
      } catch {
        /* ignore */
      } finally {
        setTimeout(() => {
          this.escPropio = false
        }, 100)
      }
    }, 80)
  }

  async stop(): Promise<void> {
    try {
      this.mod.uIOhook.stop()
    } catch {
      /* ignore */
    }
    this.handlers = {}
  }

  async keyTapCtrlV(): Promise<boolean> {
    try {
      const { uIOhook, UiohookKey } = this.mod
      const v = UiohookKey.V
      const ctrl = UiohookKey.Ctrl
      if (v == null || ctrl == null) return false
      uIOhook.keyTap(v, [ctrl])
      return true
    } catch {
      return false
    }
  }
}

export async function crearTeclado(): Promise<Teclado> {
  const mod = await tryLoadUiohook()
  if (mod) return new TecladoUiohook(mod)
  return new TecladoStub()
}
