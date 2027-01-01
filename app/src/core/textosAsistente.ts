/**
 * Textos de las funciones de asistente (editar el último dictado, clic por voz, mirar la pantalla,
 * voz Eve). Van aparte de textos.ts para no tocar el catálogo compartido. Idioma: el de la app.
 */
import { IDIOMA_ACTUAL, type Idioma } from './textos.js'

const ES = {
  EDIT_NO_HAY_DICTADO: 'No hay un dictado reciente para editar',
  EDIT_OTRA_VENTANA: 'Eso se pegó en otra ventana',
  EDIT_SIN_VENTANA: 'No pude confirmar la ventana',
  EDIT_TERMINAL_MAX: 'En la terminal no borro más de 500 caracteres',
  EDIT_BORRADO_OK: 'Borré el último dictado',
  EDIT_NO_BORRO: 'No pude borrar el último dictado',
  EDIT_NO_REESCRIBO: 'No pude reescribir el último dictado',
  EDIT_REESCRITO_OK: 'Reescribí el último dictado',
  EDIT_FALTA_IA: 'Para reescribir necesito una clave de IA en Ajustes',
  EDIT_TOPE: 'Llegué al presupuesto mensual de la API',
  CLIC_NO_SO: 'Hacer clic por voz solo funciona en Windows',
  CLIC_NO_ENCUENTRO: (q: string) => `No encuentro «${q}» en la ventana activa`,
  CLIC_CONFIRMA: (nombre: string) => `Encontré «${nombre}», no lo que pediste. ¿Hago clic?`,
  CLIC_CONFIRMA_BTN: 'Hacer clic',
  CLIC_CANCELA_BTN: 'No',
  CLIC_OK: (nombre: string) => `Hice clic en «${nombre}»`,
  CLIC_NO_PUDE: 'No pude hacer clic',
  VISION_NO_SO: 'Mirar la pantalla solo funciona en Windows',
  VISION_PRIVADA: 'No miro la pantalla con Proton Mail o el gestor de contraseñas a la vista',
  VISION_NO_PUDE: 'No pude capturar la pantalla',
  VISION_TOPE: 'Llegué al presupuesto mensual de la API: no miro la pantalla',
  VISION_FALTA_IA: 'Para mirar la pantalla necesito una clave de IA con visión',
  VISION_SIN_RESPUESTA: 'No supe qué responder sobre la pantalla',
  VISION_PREGUNTA_DEF: '¿Qué hay en la pantalla?',
  VOZ_EVE_FALLO: 'La voz Eve no respondió; uso la voz de Windows',
}

const EN: typeof ES = {
  EDIT_NO_HAY_DICTADO: 'There is no recent dictation to edit',
  EDIT_OTRA_VENTANA: 'That was pasted into another window',
  EDIT_SIN_VENTANA: "I couldn't confirm the window",
  EDIT_TERMINAL_MAX: "In a terminal I won't delete more than 500 characters",
  EDIT_BORRADO_OK: 'Deleted the last dictation',
  EDIT_NO_BORRO: "I couldn't delete the last dictation",
  EDIT_NO_REESCRIBO: "I couldn't rewrite the last dictation",
  EDIT_REESCRITO_OK: 'Rewrote the last dictation',
  EDIT_FALTA_IA: 'To rewrite I need an AI key in Settings',
  EDIT_TOPE: 'Monthly API budget reached',
  CLIC_NO_SO: 'Clicking by voice only works on Windows',
  CLIC_NO_ENCUENTRO: (q: string) => `I can't find «${q}» in the active window`,
  CLIC_CONFIRMA: (nombre: string) => `I found «${nombre}», not what you asked for. Click it?`,
  CLIC_CONFIRMA_BTN: 'Click',
  CLIC_CANCELA_BTN: 'No',
  CLIC_OK: (nombre: string) => `Clicked «${nombre}»`,
  CLIC_NO_PUDE: "I couldn't click",
  VISION_NO_SO: 'Looking at the screen only works on Windows',
  VISION_PRIVADA: "I don't look at the screen while Proton Mail or a password manager is open",
  VISION_NO_PUDE: "I couldn't capture the screen",
  VISION_TOPE: 'Monthly API budget reached: I am not looking at the screen',
  VISION_FALTA_IA: 'To look at the screen I need an AI key with vision',
  VISION_SIN_RESPUESTA: "I couldn't tell what is on the screen",
  VISION_PREGUNTA_DEF: "What's on the screen?",
  VOZ_EVE_FALLO: "The Eve voice didn't answer; using the Windows voice",
}

export type TextosAsistente = typeof ES

/** Textos según el idioma activo (se leen en cada llamada: cambiar el idioma afecta de inmediato). */
export function TA(idioma: Idioma = IDIOMA_ACTUAL): TextosAsistente {
  return idioma === 'en' ? EN : ES
}

export { ES as TEXTOS_ASISTENTE_ES, EN as TEXTOS_ASISTENTE_EN }
