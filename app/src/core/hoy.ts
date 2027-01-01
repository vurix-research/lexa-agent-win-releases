/** Resumen del día (texto) a partir de agenda + tareas + gasto. */
import { enCuanto } from './agenda.js'
import type { Evento } from './agenda.js'
import type { Tarea } from './tareas.js'
import { etiquetaVencimiento } from './tareas.js'
import { fechaLarga, formatearHora, formatearUsd, saludo } from './util.js'

export type ArmarHoyOpts = {
  agenda: Evento[]
  tareas: Tarea[]
  gastoUsdAyer?: number
  ahora?: Date
  /** Si true, pide a Haiku pulir el texto (lo hace el caller). */
  conIa?: boolean
}

export function armarResumen(opts: ArmarHoyOpts): string {
  const ahora = opts.ahora ?? new Date()
  const hoyStr = ahora.toISOString().slice(0, 10)
  const lineas: string[] = [`${saludo(ahora)} · ${fechaLarga(ahora)}`, '', 'Agenda']
  if (opts.agenda.length) {
    for (const e of opts.agenda) {
      const hora = e.todo_el_dia ? 'Todo el día' : formatearHora(e.inicio)
      let ped = `${hora}  ${e.titulo}`
      if (e.lugar) ped += ` · ${e.lugar}`
      if (!e.todo_el_dia) {
        const cuando = enCuanto(e.inicio, ahora, e.fin)
        if (cuando) ped += `  (${cuando})`
      }
      lineas.push(ped)
    }
  } else {
    lineas.push('Nada en la agenda para hoy.')
  }
  lineas.push('', 'Tareas')
  const pend = opts.tareas.filter((t) => !t.hecha)
  if (pend.length) {
    for (const t of pend) {
      const extra: string[] = []
      if (t.vencimiento) extra.push(etiquetaVencimiento(t.vencimiento, hoyStr))
      if (t.responsable) extra.push(t.responsable)
      const suf = extra.length ? ` · ${extra.join(' · ')}` : ''
      lineas.push(`- ${t.texto}${suf}`)
    }
  } else {
    lineas.push('- Sin tareas pendientes.')
  }
  lineas.push('')
  const usd = formatearUsd(opts.gastoUsdAyer ?? 0, 4)
  lineas.push(`Gasto de ayer: ${usd} USD`)
  return lineas.join('\n').replace(/\s+$/u, '') + '\n'
}

export const PROMPT_RESUMEN_IA =
  'Reescribí este resumen del día en español rioplatense, claro y breve. ' +
  'No inventes datos. No agregues búsquedas ni datos personales nuevos. ' +
  'Conservá agenda, tareas y gasto. Máximo 12 líneas.'
