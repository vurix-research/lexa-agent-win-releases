import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CLAVE_PUBLICA, firmaValida, textoFirmado } from '../../src/core/firmaActualizacion'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const sha = (c: string): string => c.repeat(86) + '=='
const datos = { version: '0.6.0', files: [{ url: 'LexaWin-Setup.exe', sha512: sha('a'), size: 10 }] }
const firmar = (d: object): string => sign(null, Buffer.from(textoFirmado(d) ?? ''), privateKey).toString('base64')
const bueno = { ...datos, firma: firmar(datos) }

describe('firma de las actualizaciones', () => {
  it('acepta lo firmado con la clave de Lexa', () => {
    expect(firmaValida(bueno, publicKey)).toBe(true)
  })

  it('rechaza sin firma, con basura o con otra clave', () => {
    expect(firmaValida(datos, publicKey)).toBe(false)
    expect(firmaValida({ ...bueno, firma: 'nada' }, publicKey)).toBe(false)
    expect(firmaValida(bueno, CLAVE_PUBLICA)).toBe(false)
    expect(firmaValida(null, publicKey)).toBe(false)
  })

  it('rechaza si cambian la versión, el archivo o el sha512', () => {
    expect(firmaValida({ ...bueno, version: '9.9.9' }, publicKey)).toBe(false)
    expect(firmaValida({ ...bueno, files: [{ url: 'LexaWin-Setup.exe', sha512: sha('b') }] }, publicKey)).toBe(false)
    expect(firmaValida({ ...bueno, files: [{ url: 'otro.exe', sha512: sha('a') }] }, publicKey)).toBe(false)
    expect(firmaValida({ ...bueno, files: [...datos.files, { url: 'x.exe', sha512: sha('b') }] }, publicKey)).toBe(false)
  })

  it('rechaza lo que la firma no cubre: packages, archivos sin sha512 o lista vacía', () => {
    expect(firmaValida({ ...bueno, packages: { x64: { path: 'x.7z', sha512: sha('b') } } }, publicKey)).toBe(false)
    expect(textoFirmado({ version: '0.6.0', files: [{ url: 'LexaWin-Setup.exe', sha2: 'x' }] })).toBeNull()
    expect(textoFirmado({ version: '0.6.0', files: [] })).toBeNull()
    expect(textoFirmado({ version: '0.6.0', files: [{ url: 'https://otro.site/x.exe', sha512: sha('a') }] })).toBeNull()
  })
})
