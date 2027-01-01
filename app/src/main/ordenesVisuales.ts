/**
 * Órdenes que necesitan la pantalla: clic por voz y mirar la pantalla.
 * Se prueban antes que las reglas de texto: si no son de este tipo, devuelven null.
 */
import type { OrdenResultado } from '../core/ordenes/tipos.js'
import { parsearMirar } from '../core/vision.js'
import { TA } from '../core/textosAsistente.js'
import { idiomaDeFrase } from '../core/idioma.js'
import { hablar } from './hablar.js'
import { clicReales, intentarClicPorVoz } from './clic.js'
import { mirarPantalla, capturarPantallaActiva, miniaturaDe, titulosDeVentanas } from './vision.js'
import { mostrarTarjetaVision } from './visionTarjeta.js'
import { configIaActual } from './claves.js'
import { rutasDesde } from '../core/paths.js'
import { app } from 'electron'

const MAX_VOZ_MIRAR = 800

export async function intentarOrdenVisual(frase: string): Promise<OrdenResultado | null> {
  const clic = await intentarClicPorVoz(frase, clicReales())
  if (clic.manejado) {
    return { intent: 'clic', local: true, ok: clic.ok, texto: clic.mensaje }
  }
  const mirar = parsearMirar(frase)
  if (mirar) {
    const idioma = idiomaDeFrase(frase)
    const r = await mirarPantalla(mirar.pregunta, {
      cfg: await configIaActual(),
      usoPath: rutasDesde(app.getPath('userData')).uso,
      ventanas: titulosDeVentanas,
      capturar: capturarPantallaActiva,
      miniatura: miniaturaDe,
      idioma,
    })
    if (r.ok) void hablar(r.texto, MAX_VOZ_MIRAR)
    if (r.ok && r.miniatura) mostrarTarjetaVision({ pregunta: mirar.pregunta, texto: r.texto, miniatura: r.miniatura })
    return { intent: 'mirar', local: false, ok: r.ok, texto: r.ok ? r.texto : r.texto || TA(idioma).VISION_SIN_RESPUESTA }
  }
  return null
}
