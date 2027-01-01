/** Selección múltiple de la lista de Tareas (puerto de Linux: _tareas_elegidas). Sin IO: lo usa el panel. */
/** Ids de las tareas que se ven en la lista, en orden. */
export function idsVisibles(grupos: Array<{ items: Array<{ id: number }> }>): number[] {
  return grupos.flatMap((g) => g.items.map((t) => t.id))
}

/** Saca de la selección lo que ya no se ve (filtro o búsqueda cambiaron). */
export function podarSeleccion(elegidas: ReadonlySet<number>, visibles: readonly number[]): Set<number> {
  const vis = new Set(visibles)
  return new Set([...elegidas].filter((id) => vis.has(id)))
}

/** «Seleccionar todo»: si ya estaban todas elegidas, la selección queda vacía (como en Linux). */
export function alternarTodas(elegidas: ReadonlySet<number>, visibles: readonly number[]): Set<number> {
  const todas = new Set(visibles)
  const igual = elegidas.size === todas.size && [...elegidas].every((id) => todas.has(id))
  return igual ? new Set() : todas
}

/** Contador de la barra: «2 de 5». */
export function textoContadorSeleccion(n: number, total: number): string {
  return `${n} de ${total}`
}
