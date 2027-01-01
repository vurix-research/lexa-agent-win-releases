/**
 * Integración con Obsidian (el «cerebro»): carpeta del vault, nombres de archivo seguros para
 * Windows, captura rápida a Inbox/ y búsqueda de solo lectura. Equivale a flow_lexa/cerebro.py.
 *
 * No corre git. No llama a la IA. Nunca escribe fuera de la carpeta elegida.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

export const CARPETA_INBOX = 'Inbox'
/** Carpetas donde Lexa puede dejar notas (igual que Linux). */
export const CARPETAS_DESTINO = ['Inbox', 'Proyectos', 'Ideas', 'Automatizaciones'] as const
export const MAX_NOMBRE = 80
export const MAX_TITULO = 48
/** Carpetas cuyas notas se enlazan con [[...]] al capturar (igual que Linux). */
export const CARPETAS_ENLACE = ['Proyectos', 'Ideas', 'Automatizaciones'] as const
export const MAX_ARCHIVOS_BUSQUEDA = 400
export const MAX_BYTES_BUSQUEDA = 80 * 1024
/** Nombres que Windows no admite como archivo (con o sin extensión). */
const RESERVADOS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
/** Caracteres prohibidos en Windows más los de control. */
// eslint-disable-next-line no-control-regex
const INVALIDOS = /[<>:"/\\|?*\u0000-\u001f]/g

/** Claves o contraseñas: no se guardan ni se mandan a la IA (mismos patrones que Linux). */
const RE_SECRETO: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bgsk_[A-Za-z0-9]{20,}/,
  /\bxai-[A-Za-z0-9]{20,}/,
  /\bGOCSPX-[A-Za-z0-9_-]{20,}/,
  /\bya29\.[A-Za-z0-9_-]{20,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bBearer\s+[A-Za-z0-9_\-.]{20,}/,
  /\bAIza[0-9A-Za-z_-]{20,}/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}/,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /(?:^|[^a-z])(?:api[_-]?key|secret[_-]?key|contraseña|password|passwd)\s*[:=]\s*\S{8,}/i,
  /\b(LEXA_ANTHROPIC_KEY|anthropic[_-]?api[_-]?key|GROQ_API_KEY)\s*[:=]\s*\S+/i,
]

export function parecesSecreto(texto: string): boolean {
  const s = texto || ''
  return RE_SECRETO.some((rx) => rx.test(s))
}

/**
 * Carpeta del vault tal como la guardó el usuario. Debe ser absoluta, no una raíz de unidad
 * (C:\) ni vacía. Devuelve la ruta normalizada o '' si no sirve.
 */
export function carpetaVaultValida(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!s || s.length > 260 || s.includes('\u0000')) return ''
  if (!path.isAbsolute(s)) return ''
  const norm = path.normalize(s).replace(/[\\/]+$/, '')
  const { root } = path.parse(norm)
  if (!norm || norm === root) return ''
  return norm
}

/** Nombre de archivo seguro para Windows: sin caracteres prohibidos, sin puntos/espacios finales, sin nombres reservados. */
export function nombreSeguro(base: unknown, fallback = 'nota'): string {
  let s = String(base ?? '').normalize('NFC').replace(INVALIDOS, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  s = s.replace(/^[. ]+/, '').replace(/[. ]+$/, '')
  s = s.slice(0, MAX_NOMBRE).replace(/[. ]+$/, '')
  if (!s) s = fallback
  const stem = s.split('.')[0] ?? s
  if (RESERVADOS.test(stem)) s = `${fallback}-${s}`
  return s
}

/** Slug para el nombre de la nota (minúsculas, guiones). Mismo criterio que Linux, adaptado a Windows. */
export function slugNota(titulo: unknown, n = 40): string {
  const s = String(titulo ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(INVALIDOS, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[-\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return nombreSeguro(s.slice(0, Math.max(1, n)).replace(/-+$/, ''), 'nota')
}

/** Resuelve `rel` dentro de `raiz` y falla si la ruta sale de ella (../, rutas absolutas, unidades). */
export function dentroDe(raiz: string, rel: string): string {
  const base = path.resolve(raiz)
  const dest = path.resolve(base, rel)
  const r = path.relative(base, dest)
  if (!r || r.startsWith('..') || path.isAbsolute(r) || /^[a-zA-Z]:/.test(r)) {
    throw new Error('ruta fuera de la carpeta de Obsidian')
  }
  return dest
}

/** Fin de línea que usa el texto (CRLF de Windows o LF). Vacío = LF. */
export function finDeLinea(texto: string): '\r\n' | '\n' {
  return /\r\n/.test(texto || '') ? '\r\n' : '\n'
}

/** Pasa cualquier fin de línea a LF, para trabajar con un solo formato en memoria. */
export function normalizarSaltos(texto: string): string {
  return String(texto ?? '').replace(/\r\n?/g, '\n')
}

export function truncarTitulo(s: string, n = MAX_TITULO): string {
  const t = s.trim()
  if (t.length <= n) return t
  return t.slice(0, n).replace(/[\s.,;:…]+$/, '') + '…'
}

export function tituloDe(texto: string): string {
  const s = normalizarSaltos(texto).trim().split('\n')[0]?.replace(/\s+/g, ' ').trim() ?? ''
  return s ? truncarTitulo(s) : 'nota'
}

export function carpetaValida(nombre: unknown): (typeof CARPETAS_DESTINO)[number] {
  const s = String(nombre ?? '').trim().toLowerCase()
  const hit = CARPETAS_DESTINO.find((c) => c.toLowerCase() === s)
  return hit ?? CARPETA_INBOX
}

export function nombreNota(fecha: Date, titulo: string): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const f = `${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}`
  const hm = `${p(fecha.getHours())}${p(fecha.getMinutes())}`
  return `${f}-${hm}-${slugNota(titulo)}.md`
}

export type NotaArmada = {
  titulo: string
  nombre: string
  carpeta: (typeof CARPETAS_DESTINO)[number]
  markdown: string
}

export function armarNota(opts: {
  texto: string
  fecha: Date
  origen?: string
  etiquetas?: string[]
  carpeta?: string
  titulo?: string
}): NotaArmada {
  const cuerpo = normalizarSaltos(opts.texto).trim()
  const titulo = opts.titulo ? truncarTitulo(opts.titulo) : tituloDe(cuerpo)
  const carpeta = carpetaValida(opts.carpeta)
  const tags = (opts.etiquetas ?? []).map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean).slice(0, 3)
  const p = (n: number) => String(n).padStart(2, '0')
  const fm = [
    '---',
    `fecha: ${opts.fecha.getFullYear()}-${p(opts.fecha.getMonth() + 1)}-${p(opts.fecha.getDate())} ${p(opts.fecha.getHours())}:${p(opts.fecha.getMinutes())}`,
    `origen: ${opts.origen || 'lexa-win'}`,
  ]
  if (tags.length) fm.push(`etiquetas: [${tags.join(', ')}]`)
  if (carpeta !== CARPETA_INBOX) fm.push(`carpeta: ${carpeta}`)
  fm.push('---')
  return {
    titulo,
    nombre: nombreNota(opts.fecha, titulo),
    carpeta,
    markdown: `${fm.join('\n')}\n\n# ${titulo}\n\n${cuerpo}\n`,
  }
}

export type ResultadoGuardar =
  | { ok: true; path: string; nombre: string; carpeta: string }
  | { ok: false; motivo: 'vacia' | 'secreto' | 'sin_carpeta' | 'error'; detalle?: string }

/**
 * Crea una nota nueva en `<vault>/<carpeta>/`. Nunca pisa una existente (O_EXCL: si el nombre
 * ya existe prueba `-2`, `-3`...). La carpeta del vault tiene que existir.
 */
export async function guardarNota(opts: {
  vault: string
  texto: string
  fecha?: Date
  origen?: string
  etiquetas?: string[]
  carpeta?: string
  titulo?: string
  /** Insertar [[enlaces]] a notas existentes (por defecto sí). */
  enlaces?: boolean
}): Promise<ResultadoGuardar> {
  const raw = normalizarSaltos(opts.texto).trim()
  if (!raw) return { ok: false, motivo: 'vacia' }
  if (parecesSecreto(raw)) return { ok: false, motivo: 'secreto' }
  const vault = carpetaVaultValida(opts.vault)
  if (!vault || !(await esDirectorio(vault))) return { ok: false, motivo: 'sin_carpeta' }
  const titulo = opts.titulo || tituloDe(raw)
  const cuerpo = opts.enlaces === false ? raw : enlazar(raw, await indiceEnlaces(vault))
  const nota = armarNota({ ...opts, texto: cuerpo, titulo, fecha: opts.fecha ?? new Date() })
  const dir = dentroDe(vault, nota.carpeta)
  await fs.mkdir(dir, { recursive: true })
  const stem = nota.nombre.replace(/\.md$/, '')
  for (let n = 1; n < 1000; n++) {
    const nombre = n === 1 ? `${stem}.md` : `${stem}-${n}.md`
    const dest = dentroDe(dir, nombre)
    try {
      await fs.writeFile(dest, nota.markdown, { encoding: 'utf8', flag: 'wx' })
      return { ok: true, path: dest, nombre, carpeta: nota.carpeta }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') {
        return { ok: false, motivo: 'error', detalle: (e as Error).message }
      }
    }
  }
  return { ok: false, motivo: 'error', detalle: 'sin nombre libre' }
}

/** Nota existente que puede enlazarse: nombre sin .md y las formas en que el texto la puede mencionar. */
export type NotaEnlazable = { stem: string; claves: string[] }

const RE_PREFIJO_FECHA = /^\d{4}-\d{2}-\d{2}(?:-\d{4})?-/

/** Claves de una nota: su nombre, el nombre sin fecha y ambos con espacios en vez de guiones. */
export function clavesDeNota(stem: string): string[] {
  const corto = stem.replace(RE_PREFIJO_FECHA, '') || stem
  const crudas = [stem, corto, stem.replace(/-/g, ' '), corto.replace(/-/g, ' ')]
  const out: string[] = []
  const vistos = new Set<string>()
  for (const c of crudas) {
    const limpia = c.split(/\s+/).join(' ').trim()
    if (limpia.length < 3) continue
    const k = limpia.toLowerCase()
    if (vistos.has(k)) continue
    vistos.add(k)
    out.push(limpia)
  }
  return out
}

/** Lee (solo lectura) las notas de Proyectos, Ideas y Automatizaciones del vault. */
export async function indiceEnlaces(vault: string): Promise<NotaEnlazable[]> {
  const root = carpetaVaultValida(vault)
  if (!root) return []
  const out: NotaEnlazable[] = []
  for (const carpeta of CARPETAS_ENLACE) {
    let ents: import('node:fs').Dirent[]
    try {
      ents = await fs.readdir(path.join(root, carpeta), { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of ents) {
      if (!e.isFile() || e.name.startsWith('.') || !/\.md$/i.test(e.name)) continue
      const stem = e.name.replace(/\.md$/i, '')
      out.push({ stem, claves: clavesDeNota(stem) })
    }
  }
  return out
}

/**
 * Cambia la primera mención de cada nota existente por [[nombre]]. Mayor a menor, sin tocar
 * lo que ya está entre [[ ]] ni las letras pegadas (vale para acentos).
 */
export function enlazar(texto: string, indice: NotaEnlazable[]): string {
  const cands: Array<{ clave: string; stem: string }> = []
  for (const n of indice) for (const clave of n.claves) cands.push({ clave, stem: n.stem })
  cands.sort((a, b) => b.clave.length - a.clave.length)
  let out = normalizarSaltos(texto ?? '')
  if (!out || !cands.length) return out
  const usados = new Set<string>()
  for (const { clave, stem } of cands) {
    if (usados.has(stem)) continue
    if (out.includes(`[[${stem}]]`)) {
      usados.add(stem)
      continue
    }
    const rx = new RegExp(`(?<!\\[\\[)(?<![\\p{L}\\p{N}_])${escaparRegex(clave)}(?![\\p{L}\\p{N}_])`, 'iu')
    if (!rx.test(out)) continue
    out = out.replace(rx, () => `[[${stem}]]`)
    usados.add(stem)
  }
  return out
}

function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Enlace obsidian:// que abre la nota dentro de Obsidian. Solo para rutas dentro del vault. */
export function uriObsidian(rutaAbsoluta: string): string {
  return `obsidian://open?path=${encodeURIComponent(rutaAbsoluta)}`
}

/** True si `p` está dentro de `vault` (y no es el vault mismo). Para abrir solo notas del cerebro. */
export function estaDentroDelVault(vault: string, p: string): boolean {
  const root = carpetaVaultValida(vault)
  if (!root || !p) return false
  const rel = path.relative(path.resolve(root), path.resolve(p))
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export async function esDirectorio(p: string): Promise<boolean> {
  try {
    return (await fs.stat(p)).isDirectory()
  } catch {
    return false
  }
}

export type HitNota = { titulo: string; rel: string; path: string }

/** Busca en títulos y contenido de .md/.txt. Solo lectura; ignora ocultas, .obsidian y .trash. */
export async function buscarNotas(vault: string, q: string, n = 8): Promise<HitNota[]> {
  const qn = normalizarBusqueda(q)
  const root = carpetaVaultValida(vault)
  if (!qn || !root || !(await esDirectorio(root))) return []
  const max = Math.max(1, Math.min(Number(n) || 8, 20))
  const out: HitNota[] = []
  let vistos = 0
  const pila: string[] = [root]
  while (pila.length && out.length < max && vistos < MAX_ARCHIVOS_BUSQUEDA) {
    const dir = pila.shift() as string
    let ents: import('node:fs').Dirent[]
    try {
      ents = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of ents) {
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name.toLowerCase() === 'node_modules') continue
        if (await fs.stat(path.join(p, '.git')).then(() => true, () => false)) continue
        pila.push(p)
        continue
      }
      if (!e.isFile() || !/\.(md|txt)$/i.test(e.name)) continue
      if (vistos++ >= MAX_ARCHIVOS_BUSQUEDA) break
      let cuerpo: string
      try {
        const st = await fs.stat(p)
        if (st.size > MAX_BYTES_BUSQUEDA) continue
        cuerpo = normalizarSaltos(await fs.readFile(p, 'utf8'))
      } catch {
        continue
      }
      if (!normalizarBusqueda(`${e.name} ${cuerpo}`).includes(qn)) continue
      const titulo = cuerpo.split('\n').slice(0, 16).map((l) => l.trim()).find((l) => l.startsWith('#'))
      out.push({
        titulo: truncarTitulo((titulo ?? e.name).replace(/^#+\s*/, ''), 80),
        rel: path.relative(root, p),
        path: p,
      })
      if (out.length >= max) break
    }
  }
  return out
}

function normalizarBusqueda(s: string): string {
  return String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}
