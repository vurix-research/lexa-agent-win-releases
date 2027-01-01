/** Paleta Ctrl+K: destinos, acciones y datos locales. Puerto de flow_lexa.buscar. */
import { T } from './textos.js'

export type HitBuscar = {
  tipo: 'ir' | 'accion' | 'tarea' | 'evento' | 'dictado' | 'grabacion' | 'nota'
  id: string
  titulo: string
  sub: string
  pagina?: string
  pestana?: string | null
  accion?: string
}

export type CtxBuscar = {
  tareas?: Array<{ id: number; texto: string; hecha?: boolean }>
  eventos?: Array<{ id: number; titulo: string; inicio: string }>
  dictados?: Array<{ texto: string; fecha: string; app?: string; _i?: number }>
  grabaciones?: Array<{ id: number; titulo: string; fecha: string }>
  /** Notas del cerebro ya buscadas (solo lectura); id = ruta del archivo. */
  notas?: Array<{ titulo: string; sub: string; path: string }>
}

const MAX = 24

const NAV: Array<[string, string]> = [
  ['inicio', 'Inicio'],
  ['lexa', 'Lexa'],
  ['agenda', 'Agenda'],
  ['grabaciones', 'Grabaciones'],
  ['dictado', 'Dictado'],
  ['ajustes', 'Ajustes'],
]

function normalizar(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function match(q: string, ...textos: string[]): boolean {
  const qn = normalizar(q)
  if (!qn) return true
  const blob = normalizar(textos.join(' '))
  const partes = qn.split(/\s+/).filter(Boolean)
  return partes.every((p) => blob.includes(p))
}

function destinos(): HitBuscar[] {
  const out: HitBuscar[] = NAV.map(([pagina, titulo]) => ({
    tipo: 'ir',
    id: `ir:${pagina}`,
    titulo: `Ir a ${titulo}`,
    sub: titulo,
    pagina,
    pestana: null,
  }))
  out.push({
    tipo: 'ir',
    id: 'ir:agenda:calendario',
    titulo: 'Ir a Calendario',
    sub: 'Agenda · Calendario',
    pagina: 'agenda',
    pestana: 'calendario',
  })
  out.push({
    tipo: 'ir',
    id: 'ir:agenda:tareas',
    titulo: 'Ir a Tareas',
    sub: 'Agenda · Tareas',
    pagina: 'agenda',
    pestana: 'tareas',
  })
  out.push({
    tipo: 'ir',
    id: 'ir:ajustes:papelera',
    titulo: 'Ir a Papelera',
    sub: 'Ajustes · Papelera',
    pagina: 'ajustes',
    pestana: 'papelera',
  })
  return out
}

function acciones(): HitBuscar[] {
  return [
    {
      tipo: 'accion',
      id: 'nueva_tarea',
      titulo: 'Nueva tarea',
      sub: 'Agenda · Tareas',
      pagina: 'agenda',
      pestana: 'tareas',
      accion: 'nueva_tarea',
    },
    {
      tipo: 'accion',
      id: 'hablar',
      titulo: 'Hablar con Lexa',
      sub: 'Lexa',
      pagina: 'lexa',
      accion: 'hablar',
    },
    {
      tipo: 'accion',
      id: 'nota_rapida',
      titulo: T.ACCION_NOTA_RAPIDA,
      sub: 'Ctrl+N',
      pagina: 'inicio',
      accion: 'nota_rapida',
    },
    {
      tipo: 'accion',
      id: 'resumen',
      titulo: 'Resumen del día',
      sub: 'Inicio',
      pagina: 'inicio',
      accion: 'resumen',
    },
  ]
}

export function buscar(q: string, ctx: CtxBuscar = {}, n = MAX): HitBuscar[] {
  const tope = Math.max(1, Math.min(48, Number(n) || MAX))
  const out: HitBuscar[] = []
  const vacio = !normalizar(q)

  for (const h of [...destinos(), ...acciones()]) {
    if (match(q, h.titulo, h.sub)) out.push(h)
    if (out.length >= tope) return out
  }
  if (vacio) return out.slice(0, tope)

  for (const t of ctx.tareas || []) {
    if (!match(q, t.texto)) continue
    out.push({
      tipo: 'tarea',
      id: `t:${t.id}`,
      titulo: t.texto,
      sub: t.hecha ? 'Tarea hecha' : 'Tarea',
      pagina: 'agenda',
      pestana: 'tareas',
    })
    if (out.length >= tope) return out
  }
  for (const e of ctx.eventos || []) {
    if (!match(q, e.titulo, e.inicio)) continue
    out.push({
      tipo: 'evento',
      id: `e:${e.id}`,
      titulo: e.titulo,
      sub: e.inicio.slice(0, 16).replace('T', ' '),
      pagina: 'agenda',
      pestana: 'calendario',
    })
    if (out.length >= tope) return out
  }
  for (const d of ctx.dictados || []) {
    if (!match(q, d.texto, d.app || '')) continue
    out.push({
      tipo: 'dictado',
      id: `d:${d._i ?? 0}`,
      titulo: d.texto.slice(0, 80),
      sub: d.app || 'Dictado',
      pagina: 'dictado',
    })
    if (out.length >= tope) return out
  }
  for (const g of ctx.grabaciones || []) {
    if (!match(q, g.titulo)) continue
    out.push({
      tipo: 'grabacion',
      id: `g:${g.id}`,
      titulo: g.titulo,
      sub: g.fecha.slice(0, 16).replace('T', ' '),
      pagina: 'grabaciones',
    })
    if (out.length >= tope) return out
  }
  for (const n of ctx.notas || []) {
    out.push({ tipo: 'nota', id: n.path, titulo: n.titulo, sub: n.sub, accion: 'abrir_nota' })
    if (out.length >= tope) return out
  }
  return out
}
