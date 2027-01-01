/**
 * Firma de las actualizaciones de Windows. Sin Electron, testeable.
 *
 * latest.yml lleva un campo `firma`: Ed25519 sobre la versión y el sha512 de cada archivo. La clave privada está solo
 * en la computadora de quien publica (scripts/firmar-release.ts), nunca en GitHub: quien entre a la cuenta de GitHub
 * no puede hacer que Lexa instale otra cosa. electron-updater comprueba después que el archivo bajado tenga ese sha512.
 */
import { verify, type KeyLike } from 'node:crypto'

/** Clave pública de Lexa. Cambiarla deja sin actualizaciones a quien tenga la versión anterior. */
export const CLAVE_PUBLICA = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAId6l/fcO8CbWTRJeDy42zu8GwmC95pdg7qJgTuBQHA4=
-----END PUBLIC KEY-----
`

/** Texto que se firma, o null si los datos no tienen la forma esperada. */
export function textoFirmado(info: unknown): string | null {
  if (typeof info !== 'object' || info === null) return null
  const { version, files, packages } = info as Record<string, unknown>
  // `packages` haría bajar un segundo archivo que la firma no cubre: Lexa no lo usa.
  if (packages !== undefined && packages !== null) return null
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return null
  if (!Array.isArray(files) || files.length === 0) return null
  const lineas: string[] = []
  for (const f of files as unknown[]) {
    if (typeof f !== 'object' || f === null) return null
    const { url, sha512 } = f as Record<string, unknown>
    if (typeof url !== 'string' || !/^[\w.-]+$/.test(url)) return null
    if (typeof sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(sha512)) return null
    lineas.push(`${url} ${sha512}`)
  }
  return ['lexa-windows', version, ...lineas].join('\n')
}

/** True solo si `info` (latest.yml ya leído) trae una firma válida de Lexa. */
export function firmaValida(info: unknown, clave: KeyLike = CLAVE_PUBLICA): boolean {
  const texto = textoFirmado(info)
  if (texto === null) return false
  const firma = (info as Record<string, unknown>).firma
  if (typeof firma !== 'string') return false
  try {
    return verify(null, Buffer.from(texto), clave, Buffer.from(firma, 'base64'))
  } catch {
    return false
  }
}
