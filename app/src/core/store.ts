/** Escritura atómica JSON (tmp + rename). Sin SQLite. */
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function escribirAtomico(
  filePath: string,
  texto: string,
  opts?: { backup?: boolean; mode?: number },
): Promise<void> {
  const dir = path.dirname(filePath)
  await fs.mkdir(dir, { recursive: true })
  if (opts?.backup) {
    try {
      await fs.copyFile(filePath, `${filePath}.bak`)
    } catch {
      /* no existía */
    }
  }
  const tmp = `${filePath}.tmp`
  try {
    await fs.writeFile(tmp, texto, { encoding: 'utf8', mode: opts?.mode ?? 0o600 })
    await fs.rename(tmp, filePath)
  } catch (e) {
    try {
      await fs.unlink(tmp)
    } catch {
      /* ignore */
    }
    throw e
  }
}

export async function leerJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, 'utf8')
    const data = JSON.parse(raw) as unknown
    return (data as T) ?? fallback
  } catch {
    return fallback
  }
}

export async function escribirJson(filePath: string, data: unknown): Promise<void> {
  await escribirAtomico(filePath, `${JSON.stringify(data, null, 2)}\n`)
}

export async function appendJsonl(filePath: string, row: unknown): Promise<void> {
  const dir = path.dirname(filePath)
  await fs.mkdir(dir, { recursive: true })
  await fs.appendFile(filePath, `${JSON.stringify(row)}\n`, 'utf8')
}
