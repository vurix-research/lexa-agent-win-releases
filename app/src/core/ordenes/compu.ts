/**
 * Órdenes de la compu sin IA (puerto de voz-sistema y voz-carpetas de Linux): batería, hora en otra
 * ciudad, temporizador, cuentas y carpetas. Reglas de las carpetas: solo dentro de las carpetas de la
 * persona, nunca pisa nada, no renombra las del sistema y nunca borra.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { textosDe, type Idioma } from '../textos.js'
import { horaDicha } from '../util.js'

export type Carpeta = 'casa' | 'escritorio' | 'documentos' | 'descargas' | 'imagenes' | 'videos' | 'musica'

/** Lo que depende de Windows/Electron. Lo conecta main al arrancar. */
export type Compu = {
  carpetas: () => Record<Carpeta, string>
  abrir: (ruta: string) => Promise<boolean>
  /** Porcentaje y si está enchufada; null si no hay batería. */
  bateria: () => Promise<{ n: number; enchufada: boolean } | null>
  avisarEn: (ms: number, texto: string) => void
  comprimir: (origen: string, destino: string) => Promise<boolean>
}

let compu: Compu | null = null
export function configurarCompu(c: Compu | null): void {
  compu = c
}

export type PedidoCompu =
  | { que: 'bateria' }
  | { que: 'hora_en'; ciudad: string; zona: string }
  | { que: 'temporizador'; segundos: number }
  | { que: 'cuenta'; valor: number }
  | { que: 'abrir'; nombre: string }
  | { que: 'crear'; nombre: string; donde: string }
  | { que: 'renombrar'; nombre: string; nuevo: string }
  | { que: 'copiar'; nombre: string; donde: string }
  | { que: 'comprimir'; nombre: string }

const sinAcentos = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const ZONAS: Record<string, string> = {
  'buenos aires': 'America/Argentina/Buenos_Aires', argentina: 'America/Argentina/Buenos_Aires', montevideo: 'America/Montevideo',
  santiago: 'America/Santiago', chile: 'America/Santiago', lima: 'America/Lima', peru: 'America/Lima', bogota: 'America/Bogota',
  colombia: 'America/Bogota', caracas: 'America/Caracas', 'ciudad de mexico': 'America/Mexico_City', mexico: 'America/Mexico_City',
  'san pablo': 'America/Sao_Paulo', brasil: 'America/Sao_Paulo', miami: 'America/New_York', 'nueva york': 'America/New_York',
  'new york': 'America/New_York', boston: 'America/New_York', chicago: 'America/Chicago', denver: 'America/Denver',
  'los angeles': 'America/Los_Angeles', 'san francisco': 'America/Los_Angeles', londres: 'Europe/London', london: 'Europe/London',
  madrid: 'Europe/Madrid', espana: 'Europe/Madrid', barcelona: 'Europe/Madrid', paris: 'Europe/Paris', roma: 'Europe/Rome',
  berlin: 'Europe/Berlin', moscu: 'Europe/Moscow', dubai: 'Asia/Dubai', india: 'Asia/Kolkata', 'hong kong': 'Asia/Hong_Kong',
  china: 'Asia/Shanghai', pekin: 'Asia/Shanghai', tokio: 'Asia/Tokyo', tokyo: 'Asia/Tokyo', japon: 'Asia/Tokyo',
  sidney: 'Australia/Sydney', sydney: 'Australia/Sydney',
}

const NUMEROS: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30, media: 0.5,
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, half: 0.5 }

function numero(s: string): number {
  return NUMEROS[s] ?? Number(s.replace(',', '.'))
}

function cuenta(n: string): number | null {
  // «15 percent of 230» vale también sin «what's».
  const m = n.match(/^(?:cuanto (?:es|son|da)|calcula(?:me)?|what is|what s|what['’]s|calculate)\s+(.+)$/) ?? n.match(/^(\d+(?:[.,]\d+)?\s*(?:%|percent|por ciento) (?:of|de) \d+(?:[.,]\d+)?)$/)
  if (!m) return null
  const e = m[1]!.replace(/\?$/, '').trim()
  const num = '(-?\\d+(?:[.,]\\d+)?)'
  const pct = e.match(new RegExp(`^(?:el )?${num}\\s*(?:%|por ciento|percent) (?:de|of) ${num}$`))
  if (pct) return (numero(pct[1]!) * numero(pct[2]!)) / 100
  const op = e.match(new RegExp(`^${num}\\s*(\\+|mas|plus|-|menos|minus|\\*|x|por|times|/|dividido(?: por| entre)?|entre|divided by)\\s*${num}$`))
  if (!op) return null
  const a = numero(op[1]!)
  const b = numero(op[3]!)
  const o = op[2]!
  if (o === '+' || o === 'mas' || o === 'plus') return a + b
  if (o === '-' || o === 'menos' || o === 'minus') return a - b
  if (o === '*' || o === 'x' || o === 'por' || o === 'times') return a * b
  return b === 0 ? null : a / b
}

/** Reconoce el pedido, o null si no es de estos. `frase` conserva mayúsculas para los nombres. */
export function pedidoCompu(frase: string): PedidoCompu | null {
  const raw = (frase || '').trim().replace(/[.!¡¿?]+$/g, '').replace(/^[¡¿]+/, '').replace(/\s+/g, ' ')
  const n = sinAcentos(raw)
  // Los índices de `n` sirven en `raw`: quitar acentos no cambia el largo de la frase compuesta.
  const orig = raw.normalize('NFC')
  const tal = (m: RegExpMatchArray, i: number) => {
    const desde = n.indexOf(m[i]!, m.index ?? 0)
    return desde < 0 ? m[i]!.trim() : orig.slice(desde, desde + m[i]!.length).trim()
  }

  if (/^(?:cuanta bateria(?: (?:me )?queda)?(?: tengo)?|(?:como esta la )?bateria|how much battery(?: is left| do i have(?: left)?)?|battery)$/.test(n)) return { que: 'bateria' }

  const hora = n.match(/^(?:que hora es|hora|what time is it) (?:en|in) (.+)$/)
  if (hora) {
    const zona = ZONAS[hora[1]!]
    return zona ? { que: 'hora_en', ciudad: tal(hora, 1), zona } : null
  }

  const temp = n.match(/^(?:pone(?:me)?|pon|set|arma(?:me)?)?\s*(?:un |a )?(?:temporizador|timer) (?:de |por |for )?(\d+|[a-z]+) (segundos?|minutos?|horas?|seconds?|minutes?|hours?)$/)
    // En inglés la duración puede ir antes: «a 10 minute timer».
    ?? n.match(/^(?:(?:set|start) )?(?:(?:a|an) )?(\d+|[a-z]+)[ -](second|minute|hour)s? timer$/)
  if (temp) {
    const u = temp[2]!
    const s = Math.round(numero(temp[1]!) * (/^(seg|sec)/.test(u) ? 1 : /^min/.test(u) ? 60 : 3600))
    return s > 0 && s <= 86_400 ? { que: 'temporizador', segundos: s } : null
  }

  const valor = cuenta(n)
  if (valor !== null && Number.isFinite(valor)) return { que: 'cuenta', valor }

  let m = n.match(/^(?:crea(?:me)?|crear|hace(?:me)?|create|make) (?:una |a )?(?:nueva |new )?(?:carpeta|folder) (?:que se llame |llamada |called |named )?(.+?)(?: (?:en|in) (?:mi |mis |my |el |la )?([a-z]+))?$/)
  if (m) return { que: 'crear', nombre: tal(m, 1), donde: m[2] ?? 'escritorio' }
  m = n.match(/^(?:renombra(?:me|r)?|rename) (?:la carpeta |el archivo |the folder |the file )?(.+?) (?:a|como|to) (.+)$/)
  if (m) return { que: 'renombrar', nombre: tal(m, 1), nuevo: tal(m, 2) }
  m = n.match(/^(?:copia(?:me|r)?|copy) (?:la carpeta|el archivo|the folder|the file) (.+) (?:a|en|to) (?:mi |mis |my |el |la )?([a-z]+)$/)
  if (m) return { que: 'copiar', nombre: tal(m, 1), donde: m[2]! }
  m = n.match(/^(?:comprimi(?:r|me)?|compress|zip|hace(?:me)? (?:un )?zip (?:de|of)) (?:la carpeta |el archivo |the folder |the file )?(.+)$/)
  if (m) return { que: 'comprimir', nombre: tal(m, 1) }
  m = n.match(/^(?:abri(?:me)?|abrir|mostra(?:me)?|open|show me) (?:(?:mi|la|el|my|the) )?(?:carpeta|folder) (?:de |of )?(?:mis |my )?(.+)$/)
  if (m) return { que: 'abrir', nombre: tal(m, 1) }
  m = n.match(/^(?:abri(?:me)?|abrir|mostrame|open|show me) (?:(?:mis?|las?|los?|my|the) )?(descargas|documentos|escritorio|imagenes|fotos|videos|musica|downloads|documents|desktop|pictures|music)$/)
  if (m) return { que: 'abrir', nombre: m[1]! }
  return null
}

const ALIAS: Record<string, Carpeta> = {
  escritorio: 'escritorio', desktop: 'escritorio', documentos: 'documentos', documents: 'documentos', descargas: 'descargas',
  downloads: 'descargas', imagenes: 'imagenes', fotos: 'imagenes', pictures: 'imagenes', videos: 'videos', musica: 'musica', music: 'musica',
}

const RESERVADO = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?$/i

export function nombreValido(n: string): boolean {
  return Boolean(n) && n.length <= 120 && !/[\\/:*?"<>|]/.test(n) && !/^\.|[. ]$/.test(n) && !RESERVADO.test(n)
}

const existe = (p: string) => fs.lstat(p).then(() => true, () => false)
const con = (texto: string, v: Record<string, string>) => texto.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '')
const igual = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

/** Lo que se llama así, mirando solo el primer nivel de las carpetas de la persona. */
async function buscar(nombre: string, carpetas: Record<Carpeta, string>): Promise<string[]> {
  const q = sinAcentos(nombre)
  const halladas = new Set<string>()
  for (const base of new Set(Object.values(carpetas))) {
    const hijos = await fs.readdir(base).catch(() => [] as string[])
    for (const h of hijos) {
      if (h.startsWith('.') || h.toLowerCase() === 'appdata') continue
      if (sinAcentos(h) === q || sinAcentos(path.parse(h).name) === q) halladas.add(path.join(base, h))
    }
  }
  return [...halladas]
}

type Respuesta = { ok: boolean; texto: string }
const mal = (texto: string): Respuesta => ({ ok: false, texto })
const bien = (texto: string): Respuesta => ({ ok: true, texto })

export async function ejecutarCompu(p: PedidoCompu, ahora: Date = new Date(), idioma: Idioma = 'es'): Promise<Respuesta> {
  const T = textosDe(idioma)
  const decimal = (v: number) => (idioma === 'en' ? String(v) : String(v).replace('.', ','))
  if (p.que === 'cuenta') return bien(con(T.ORDEN_CUENTA, { n: decimal(Math.round(p.valor * 10_000) / 10_000) }))
  if (p.que === 'hora_en') {
    let hora = new Intl.DateTimeFormat('es', { timeZone: p.zona, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(ahora)
    if (idioma === 'en') {
      const [h, m] = hora.split(':').map(Number)
      hora = horaDicha(new Date(2000, 0, 1, h, m), 'en')
    }
    return bien(con(T.ORDEN_HORA_EN, { ciudad: p.ciudad, hora }))
  }
  const c = compu
  if (!c) return mal(T.NO_PUDE)
  if (p.que === 'bateria') {
    const b = await c.bateria()
    if (!b) return mal(T.ORDEN_SIN_BATERIA)
    return bien(con(b.enchufada ? T.ORDEN_BATERIA_CARGANDO : T.ORDEN_BATERIA, { n: String(b.n) }))
  }
  if (p.que === 'temporizador') {
    c.avisarEn(p.segundos * 1000, T.ORDEN_TEMPORIZADOR_FIN)
    const min = p.segundos >= 60
    const n = min ? Math.round((p.segundos / 60) * 10) / 10 : p.segundos
    return bien(con(min ? T.ORDEN_TEMPORIZADOR_MIN : T.ORDEN_TEMPORIZADOR_SEG, { n: decimal(n) }))
  }

  const carpetas = c.carpetas()
  const sistema = Object.values(carpetas)
  if (p.que === 'crear') {
    const clave = ALIAS[sinAcentos(p.donde)]
    const base = clave ? carpetas[clave] : (await buscar(p.donde, carpetas))[0]
    if (!base) return mal(con(T.ORDEN_NO_ENCONTRE, { nombre: p.donde }))
    if (!nombreValido(p.nombre)) return mal(T.ORDEN_NOMBRE_MALO)
    const final = path.join(base, p.nombre)
    if (await existe(final)) return mal(con(T.ORDEN_YA_HAY, { nombre: p.nombre }))
    await fs.mkdir(final)
    return bien(con(T.ORDEN_CREADA, { nombre: p.nombre, donde: path.basename(base) }))
  }

  const alias = ALIAS[sinAcentos(p.nombre)]
  const halladas = alias ? [carpetas[alias]] : await buscar(p.nombre, carpetas)
  if (!halladas.length) return mal(con(T.ORDEN_NO_ENCONTRE, { nombre: p.nombre }))
  if (halladas.length > 1) return mal(con(T.ORDEN_HAY_VARIAS, { nombre: p.nombre }))
  const origen = halladas[0]!
  const nombre = path.basename(origen)
  if (p.que === 'abrir') return (await c.abrir(origen)) ? bien(con(T.ORDEN_ABRI, { nombre })) : mal(T.NO_PUDE)
  if (sistema.some((s) => igual(s, origen))) return mal(T.ORDEN_DEL_SISTEMA)

  if (p.que === 'renombrar') {
    if (!nombreValido(p.nuevo)) return mal(T.ORDEN_NOMBRE_MALO)
    // Un archivo conserva su extensión si no dijiste otra.
    const esArchivo = (await fs.stat(origen)).isFile()
    const nuevo = esArchivo && !path.extname(p.nuevo) ? p.nuevo + path.extname(origen) : p.nuevo
    const final = path.join(path.dirname(origen), nuevo)
    if (await existe(final)) return mal(con(T.ORDEN_YA_HAY, { nombre: nuevo }))
    await fs.rename(origen, final)
    return bien(con(T.ORDEN_RENOMBRADA, { nombre, nuevo }))
  }
  if (p.que === 'copiar') {
    const clave = ALIAS[sinAcentos(p.donde)]
    const destino = clave ? carpetas[clave] : (await buscar(p.donde, carpetas))[0]
    if (!destino) return mal(con(T.ORDEN_NO_ENCONTRE, { nombre: p.donde }))
    if (igual(destino, origen) || path.resolve(destino).startsWith(path.resolve(origen) + path.sep)) return mal(T.NO_PUDE)
    const final = path.join(destino, nombre)
    if (await existe(final)) return mal(con(T.ORDEN_YA_HAY, { nombre }))
    await fs.cp(origen, final, { recursive: true, force: false, errorOnExist: true })
    return bien(con(T.ORDEN_COPIADA, { nombre, donde: path.basename(destino) }))
  }
  const zip = `${origen}.zip`
  if (await existe(zip)) return mal(con(T.ORDEN_YA_HAY, { nombre: `${nombre}.zip` }))
  return (await c.comprimir(origen, zip)) ? bien(con(T.ORDEN_COMPRIMIDA, { nombre })) : mal(T.NO_PUDE)
}
