/** Qué tarea va primero en Inicio: vencidas, después por prioridad y por fecha. */
type Ordenable = { hecha: boolean; vencimiento: string | null; prioridad: string }

export function ordenarPorUrgencia<T extends Ordenable>(tareas: T[], ahora: Date = new Date()): T[] {
  const vencida = (t: T) => (t.vencimiento && new Date(t.vencimiento).getTime() < ahora.getTime() ? 0 : 1)
  const fecha = (t: T) => (t.vencimiento ? new Date(t.vencimiento).getTime() : Number.MAX_SAFE_INTEGER)
  return tareas.filter((t) => !t.hecha).sort((a, b) => vencida(a) - vencida(b) || a.prioridad.localeCompare(b.prioridad) || fecha(a) - fecha(b))
}

/** La misma hora, mañana (contando desde hoy, no desde el vencimiento viejo). */
export function aManana(vencimiento: string | null, ahora: Date = new Date()): string {
  const base = vencimiento ? new Date(vencimiento) : new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 9, 0)
  const d = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1, base.getHours(), base.getMinutes())
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`
}
