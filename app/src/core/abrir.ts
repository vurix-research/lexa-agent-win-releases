/**
 * Abrir app/web con lista blanca. Solo destinos conocidos.
 * En Windows: shell.openExternal / shell.openPath vía callback inyectado.
 */

import { textosDe, type Idioma } from './textos.js'

export type DestinoAbrir = {
  id: string
  /** Frases normalizadas (sin tildes) que disparan este destino. */
  aliases: string[]
  /** URL https o esquema conocido. */
  url?: string
  /** App id / ruta relativa (Windows). */
  app?: string
}

/** Lista blanca E3: webs comunes + apps genéricas. */
export const LISTA_BLANCA: DestinoAbrir[] = [
  {
    id: 'youtube',
    aliases: ['youtube', 'you tube', 'yt'],
    url: 'https://www.youtube.com',
  },
  {
    id: 'gmail',
    aliases: ['gmail', 'mail de trabajo', 'correo de trabajo'],
    url: 'https://mail.google.com',
  },
  {
    id: 'calendar',
    aliases: ['calendar', 'calendario', 'google calendar'],
    url: 'https://calendar.google.com',
  },
  {
    id: 'google',
    aliases: ['google', 'buscador'],
    url: 'https://www.google.com',
  },
  {
    id: 'spotify',
    aliases: ['spotify', 'musica'],
    url: 'https://open.spotify.com',
  },
  {
    id: 'twitter',
    aliases: ['twitter', 'x', 'tuiter'],
    url: 'https://x.com',
  },
  {
    id: 'instagram',
    aliases: ['instagram', 'insta', 'ig'],
    url: 'https://www.instagram.com',
  },
  {
    id: 'whatsapp',
    aliases: ['whatsapp', 'wasap', 'whats app'],
    url: 'https://web.whatsapp.com',
  },
  {
    id: 'github',
    aliases: ['github', 'git hub'],
    url: 'https://github.com',
  },
  {
    id: 'claude',
    aliases: ['claude', 'claude ai', 'claude web'],
    url: 'https://claude.ai',
  },
  {
    id: 'netflix',
    aliases: ['netflix'],
    url: 'https://www.netflix.com',
  },
  {
    id: 'notepad',
    aliases: ['bloc de notas', 'notepad', 'bloc'],
    app: 'notepad.exe',
  },
  {
    id: 'calculadora',
    aliases: ['calculadora', 'calculator', 'calc'],
    app: 'calc.exe',
  },
  {
    id: 'explorador',
    aliases: ['explorador', 'archivos', 'explorer', 'carpeta'],
    app: 'explorer.exe',
  },
]

function strip(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const RE_ABRIR = /^(?:abri|abrir|abrime|abre|open|entra(?:r)?(?:\s+a)?|anda(?:\s+a)?|ir\s+a|go\s+to)\s+/

/** True si la frase pide abrir algo (aunque no esté en la lista). */
export function pareceAbrir(texto: string): boolean {
  const n = strip(texto)
  return RE_ABRIR.test(n) || /^(pone|poner|pon)\s+(youtube|spotify|gmail|netflix)\b/.test(n)
}

export function resolverAbrir(texto: string): DestinoAbrir | null {
  let n = strip(texto)
  n = n.replace(RE_ABRIR, '')
  n = n.replace(/^(?:el|la|mi|the|a|al|los|las)\s+/, '')
  n = n.trim()
  if (!n) return null
  for (const d of LISTA_BLANCA) {
    // «reunión el viernes en el calendario» es agenda: el calendario se abre solo si se pide a él.
    if (d.id === 'calendar') {
      if (d.aliases.includes(n)) return d
      continue
    }
    for (const a of d.aliases) {
      if (n === a || n.startsWith(a + ' ') || n.endsWith(' ' + a) || n.includes(' ' + a + ' ')) {
        return d
      }
    }
  }
  return null
}

export type AbrirFn = (destino: DestinoAbrir) => Promise<boolean>

let abrirImpl: AbrirFn | null = null

export function setAbrirImpl(fn: AbrirFn | null): void {
  abrirImpl = fn
}

export async function abrirDestino(destino: DestinoAbrir, idioma: Idioma = 'es'): Promise<{ ok: boolean; texto: string }> {
  const t = textosDe(idioma)
  const con = (s: string, nombre: string) => s.replace('{nombre}', () => nombre)
  if (!destino.url && !destino.app) {
    return { ok: false, texto: con(t.ORDEN_APP_NO_SE, destino.id) }
  }
  const nombre = etiqueta(destino, idioma)
  if (abrirImpl) {
    const ok = await abrirImpl(destino)
    return { ok, texto: con(ok ? t.ORDEN_APP_ABIERTA : t.ORDEN_APP_FALLO, nombre) }
  }
  // Sin Electron (tests): solo confirmar resolución.
  return { ok: true, texto: con(t.ORDEN_APP_ABRIRIA, nombre) }
}

const EN_INGLES: Record<string, string> = { notepad: 'Notepad', calculadora: 'Calculator', explorador: 'File Explorer' }

function etiqueta(d: DestinoAbrir, idioma: Idioma): string {
  if (idioma === 'en' && EN_INGLES[d.id]) return EN_INGLES[d.id]!
  const map: Record<string, string> = {
    youtube: 'YouTube',
    gmail: 'Gmail',
    google: 'Google',
    spotify: 'Spotify',
    twitter: 'X',
    instagram: 'Instagram',
    whatsapp: 'WhatsApp',
    github: 'GitHub',
    claude: 'Claude',
    calendar: idioma === 'en' ? 'Calendar' : 'el calendario',
    netflix: 'Netflix',
    notepad: 'el Bloc de notas',
    calculadora: 'la calculadora',
    explorador: 'el Explorador',
  }
  return map[d.id] || d.id
}
