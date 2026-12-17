/**
 * Límites de envío y demora "humana", para no parecer un bot ante WhatsApp.
 * Lógica pura (el reloj y el azar se pueden inyectar), testeada en test/limite.test.js.
 */

/** Ventana deslizante: como mucho `maximo` eventos por clave en `ventanaMs`. */
export function crearLimitador({ maximo, ventanaMs = 60_000, ahora = Date.now }) {
  const eventos = new Map(); // clave → timestamps
  return {
    /** Registra el evento y devuelve true si entra en el límite; si no, false (y no lo registra). */
    permitir(clave = 'global') {
      const t = ahora();
      const lista = (eventos.get(clave) ?? []).filter((x) => t - x < ventanaMs);
      if (lista.length >= maximo) {
        eventos.set(clave, lista);
        return false;
      }
      lista.push(t);
      eventos.set(clave, lista);
      return true;
    },
  };
}

/** Milisegundos al azar entre `minMs` y `maxMs`. */
export const demoraAlAzar = (minMs, maxMs, azar = Math.random) => Math.round(minMs + azar() * (maxMs - minMs));
