/** ¿Seguro que no hay micrófono? Si no se puede preguntar, no lo damos por faltante. */
export async function sinMicrofono(enumerar: () => Promise<ReadonlyArray<{ kind: string }>>): Promise<boolean> {
  try {
    return !(await enumerar()).some((d) => d.kind === 'audioinput')
  } catch {
    return false
  }
}
