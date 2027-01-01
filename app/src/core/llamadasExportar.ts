/** Exportar una grabación con sus notas a Markdown o HTML (para PDF con printToPDF). */
import { T } from './textos.js'
import { formatearDuracion } from './util.js'
import type { NotasGrabacion } from './llamadas.js'
import { marcaSeg } from './llamadasAudio.js'

export type DatosExport = {
  titulo: string
  fecha: string
  duracionSec?: number | undefined
}

export function nombreArchivo(titulo: string, fecha: string): string {
  const base = String(titulo || 'grabacion')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60)
  const dia = String(fecha || '').slice(0, 10)
  return `${base || 'grabacion'}${dia ? `-${dia}` : ''}`
}

function lineasTareas(n: NotasGrabacion): string[] {
  return n.tareas.map((t) => {
    const quien = t.responsable ? ` (${t.responsable})` : ''
    return `- [${t.hecha ? 'x' : ' '}] ${t.texto}${quien}`
  })
}

function metaGrabacion(d: DatosExport): string {
  const meta = [d.fecha.slice(0, 16).replace('T', ' ')]
  if (d.duracionSec != null) meta.push(formatearDuracion(d.duracionSec))
  return meta.join(' · ')
}

/** Secciones en Markdown (sin título ni fecha): resumen, decisiones, tareas, mis notas, transcripción. */
function cuerpoMarkdown(n: NotasGrabacion | null): string {
  const out: string[] = []
  if (n?.resumen) out.push(`## ${T.NOTAS_LEXA}`, '', n.resumen, '')
  if (n?.decisiones.length) out.push(`## ${T.LLAM_DECISIONES}`, '', ...n.decisiones.map((x) => `- ${x}`), '')
  if (n?.tareas.length) out.push(`## ${T.LLAM_TAREAS}`, '', ...lineasTareas(n), '')
  if (n?.misNotas.trim()) out.push(`## ${T.NOTAS_MIS}`, '', n.misNotas.trim(), '')
  if (n?.transcripcion?.length) {
    out.push(`## ${T.LLAM_TRANS_TIT}`, '')
    for (const s of n.transcripcion) out.push(`**${marcaSeg(s.t)}** ${s.quien ? `${s.quien}: ` : ''}${s.texto}`, '')
  }
  return out.join('\n')
}

/** Markdown completo: título, fecha y duración, y después las secciones. */
export function markdownGrabacion(d: DatosExport, n: NotasGrabacion | null): string {
  const cab = [`# ${n?.titulo || d.titulo}`, '', `_${metaGrabacion(d)}_`, '']
  return [...cab, cuerpoMarkdown(n)].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Markdown muy simple a HTML: encabezados, viñetas, negrita y párrafos. Todo escapado. */
export function mdAHtml(md: string): string {
  const html: string[] = []
  let lista = false
  const cerrar = () => {
    if (lista) {
      html.push('</ul>')
      lista = false
    }
  }
  for (const crudo of md.split('\n')) {
    const linea = esc(crudo)
    if (/^##\s+/.test(crudo)) {
      cerrar()
      html.push(`<h2>${linea.replace(/^##\s+/, '')}</h2>`)
    } else if (/^- /.test(crudo)) {
      if (!lista) {
        html.push('<ul>')
        lista = true
      }
      html.push(`<li>${linea.slice(2).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`)
    } else if (!crudo.trim()) {
      cerrar()
    } else {
      cerrar()
      html.push(`<p>${linea.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`)
    }
  }
  cerrar()
  return html.join('\n')
}

/** Documento HTML para imprimir a PDF (Electron printToPDF). */
export function htmlGrabacion(d: DatosExport, n: NotasGrabacion | null): string {
  const titulo = esc(n?.titulo || d.titulo)
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${titulo}</title>
<style>
body{font-family:Segoe UI,Arial,sans-serif;color:#111;font-size:11pt;line-height:1.45;margin:0}
h1{font-size:20pt;margin:0 0 4pt}
h2{font-size:13pt;margin:16pt 0 6pt;border-bottom:1px solid #ddd;padding-bottom:2pt}
p{margin:4pt 0}ul{margin:4pt 0 4pt 18pt;padding:0}li{margin:2pt 0}
.meta{color:#555;font-size:9.5pt}
</style></head><body>
<h1>${titulo}</h1>
<div class="meta">${esc(metaGrabacion(d))}</div>
${mdAHtml(cuerpoMarkdown(n))}
</body></html>`
}
