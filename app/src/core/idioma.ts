/**
 * En qué idioma habló la persona: se decide frase por frase (sin estado) contando palabras comunes.
 * Español con palabras en inglés («abrí Spotify», «poné play») es español. Ante la duda
 * («YouTube», «ok»), el idioma de la app.
 */
import { IDIOMA_ACTUAL, type Idioma } from './textos.js'

const palabras = (s: string) => new Set(s.split(' '))

// Sin «a», «no», «me»: están en los dos idiomas.
const ES = palabras(
  'el la los las de del que qué en un una unos unas mi mis tu por para con al es son hay tengo hoy manana y o si sí ' +
  'abri abrir abrime abre pone poneme pon agenda agendar agendame anota anotame agrega agregame mueve mover mové borra borrar ' +
  'cancela cancelar elimina deshace deshacer deshacé decime dime cuanto cuanta como hora dia semana nota notas busca buscame ' +
  'clima llover llueve temperatura tiempo cuando crea renombra copia comprimi mostra mostrame lista gracias tarea tareas reunion cita queda ' +
  'bateria temporizador calculadora bloc quiero necesito hacer hace haz mira mirame fijate pantalla manda subi baja bloquea contame ' +
  'eso esto ya hice marca marcar tacha completa recordame donde cual quien modo trabajo',
)

const EN = palabras(
  'the an of to my is are am was what how much many do does did i you will would can could it in on at for with and from this that ' +
  'open close set add remind schedule book move reschedule cancel delete remove search find take note notes show tell when say work mode ' +
  'minute minutes hour hours second seconds today tonight tomorrow week next meeting appointment lunch dinner yes yeah undo ' +
  'battery weather rain time date day call send buy bought done already mark task tasks calendar screen click start create rename copy ' +
  'quit exit kill volume brightness up down unmute louder quieter window snap minimize maximize lock shut restart screenshot ' +
  'left about mute turn play pause some song have got get new please lock error says monday tuesday wednesday thursday friday saturday sunday',
)

export function idiomaDeFrase(frase: string, porDefecto: Idioma = IDIOMA_ACTUAL): Idioma {
  const toks = String(frase || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
  let es = 0
  let en = 0
  for (const t of toks) {
    if (ES.has(t)) es++
    if (EN.has(t)) en++
  }
  if (en > es) return 'en'
  if (es > 0) return 'es'
  return porDefecto
}
