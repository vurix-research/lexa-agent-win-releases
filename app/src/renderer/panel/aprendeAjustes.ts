/** Ajustes › Lo que aprende: lo que Lexa recuerda (frases enseñadas y palabras), con Borrar y Deshacer. */
import type { LexaApi } from '../../shared/ipc'
import { T } from '../../core/textos'

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

type Borrado = { tipo: 'frase' | 'palabra'; clave: string; valor: string }
let ultimo: Borrado | null = null

export type DatosAprende = { frases: Array<{ frase: string; orden: string }>; palabras: Array<[string, string]> }

function lista(tit: string, det: string, vacio: string, filas: Array<{ texto: string; sub: string }>, tipo: Borrado['tipo']): string {
  const cuerpo = filas.length
    ? filas
        .map(
          (f, i) => `<div class="fila-ajustes" data-testid="aprende-${tipo}">
      <div class="fila-ajustes-col"><div class="fila-ajustes-tit">${esc(f.texto)}</div><div class="fila-ajustes-sub">${esc(f.sub)}</div></div>
      <button type="button" class="boton-vidrio" data-borrar="${tipo}" data-i="${i}">${esc(T.BTN_BORRAR)}</button></div>`,
        )
        .join('<div class="sep"></div>')
    : `<p class="vacio">${esc(vacio)}</p>`
  return `<section class="tarjeta"><div class="titulo-seccion">${esc(tit)}</div><div class="meta">${esc(det)}</div>${cuerpo}</section>`
}

export function renderAprende(d: DatosAprende, borrado: Borrado | null): string {
  const aviso = borrado
    ? `<div class="fila-botones"><span class="meta" data-testid="aprende-borrado">${esc(T.APRENDE_BORRADO.replace('{que}', borrado.clave))}</span>
        <button type="button" class="boton-vidrio" data-testid="aprende-deshacer">${esc(T.BTN_DESHACER)}</button></div>`
    : ''
  return `<div class="cuerpo">${esc(T.APRENDE_SUB)}</div>
    ${aviso}
    ${lista(T.APRENDE_FRASES, T.APRENDE_FRASES_DET, T.APRENDE_FRASES_VACIO, d.frases.map((f) => ({ texto: f.frase, sub: f.orden })), 'frase')}
    ${lista(T.APRENDE_PALABRAS, T.APRENDE_PALABRAS_DET, T.APRENDE_PALABRAS_VACIO, d.palabras.map(([mal, bien]) => ({ texto: bien, sub: mal })), 'palabra')}
    <div class="meta">${esc(T.APRENDE_PIE)}</div>`
}

export async function llenarAprende(slot: HTMLElement, api: LexaApi): Promise<void> {
  const d: DatosAprende = { frases: await api.getAprendidas(), palabras: await api.getDiccionario() }
  slot.innerHTML = renderAprende(d, ultimo)
  const otraVez = () => llenarAprende(slot, api)
  slot.querySelectorAll<HTMLElement>('[data-borrar]').forEach((b) => {
    b.addEventListener('click', () => {
      const i = Number(b.dataset.i)
      void (async () => {
        if (b.dataset.borrar === 'frase') {
          const f = d.frases[i]!
          await api.borrarAprendida(f.frase)
          ultimo = { tipo: 'frase', clave: f.frase, valor: f.orden }
        } else {
          const [mal, bien] = d.palabras[i]!
          await api.borrarDiccionarioPar(mal)
          ultimo = { tipo: 'palabra', clave: mal, valor: bien }
        }
        await otraVez()
      })()
    })
  })
  slot.querySelector('[data-testid="aprende-deshacer"]')?.addEventListener('click', () => {
    const u = ultimo
    if (!u) return
    ultimo = null
    void (u.tipo === 'frase' ? api.ensenar(u.clave, u.valor) : api.setDiccionarioPar(u.clave, u.valor)).then(otraVez)
  })
}
