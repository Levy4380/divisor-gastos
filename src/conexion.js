/**
 * Reglas sobre la conexión que no dependen de Baileys (testeadas en test/conexion.test.js).
 */

/** Más de esto entre dos "latidos" del proceso = estuvo congelado (Laravel Cloud lo hibernó). */
export const CONGELADO_MS = 15_000;

/** true si el proceso estuvo congelado: el último latido quedó demasiado atrás. */
export const seCongelo = (ultimoLatido, ahora = Date.now()) => ahora - ultimoLatido > CONGELADO_MS;

/** Timestamp de un mensaje de Baileys (segundos, a veces como Long) → milisegundos. */
export function timestampMs(ts) {
  if (ts === null || ts === undefined) return 0;
  const seg = typeof ts === 'object' ? (ts.toNumber?.() ?? Number(ts)) : Number(ts);
  return Number.isFinite(seg) ? seg * 1000 : 0;
}

/**
 * Solo se atienden los mensajes "en vivo": los que se mandaron con el bot ya conectado.
 * Lo que se mandó mientras dormía (WhatsApp lo entrega al reconectar) se ignora.
 * Margen de 5 s por diferencias de reloj; además, nada de más de 2 minutos.
 */
export function esEnVivo(timestampMensajeMs, conectadoDesdeMs, ahora = Date.now()) {
  if (!timestampMensajeMs || !conectadoDesdeMs) return false;
  return timestampMensajeMs >= conectadoDesdeMs - 5_000 && ahora - timestampMensajeMs <= 120_000;
}
