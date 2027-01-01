/** La vuelta atrás de la última orden, compartida entre el panel y F12. */
import { crearDeshacerOrden } from '../core/deshacerOrden.js'
import { pilaDeshacer } from '../core/deshacerAgenda.js'

export const deshacerOrden = crearDeshacerOrden(pilaDeshacer)
