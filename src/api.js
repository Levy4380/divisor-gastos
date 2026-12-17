/** Cliente mínimo de la API del divisor (la rama main). */

// Acepta la URL con o sin /api al final: https://app.laravel.cloud o https://app.laravel.cloud/api
const BASE = (process.env.API_URL ?? '').replace(/\/+$/, '').replace(/\/api$/, '');

export class ErrorApi extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

async function pedir(metodo, ruta, cuerpo) {
  const r = await fetch(`${BASE}/api${ruta}`, {
    method: metodo,
    headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const datos = await r.json().catch(() => null);
  return { status: r.status, datos };
}

/** @returns {Promise<{ salida: object, version: number }>} */
export async function obtenerSalida(token) {
  const { status, datos } = await pedir('GET', `/salidas/${encodeURIComponent(token)}`);
  if (status === 404) throw new ErrorApi(404, 'No encontré esa salida. ¿El link está bien?');
  if (status !== 200) throw new ErrorApi(status, `La API respondió ${status}.`);
  return datos;
}

/**
 * Lee la salida, le aplica `cambio` y la guarda. Si otra persona guardó en el medio (409),
 * vuelve a leer y reintenta, así no se pisan los cambios que se hacen desde la app.
 * `cambio(salida)` devuelve `{ salida, ... }` para guardar, `{ error }`, o un objeto sin `salida` si no hay nada que guardar.
 */
export async function modificarSalida(token, cambio, intentos = 4) {
  for (let i = 0; i < intentos; i++) {
    const { salida, version } = await obtenerSalida(token);
    const r = cambio(salida);
    if (r.error || !r.salida) return r; // nada que guardar
    const { status, datos } = await pedir('PUT', `/salidas/${encodeURIComponent(token)}`, { version, salida: r.salida });
    if (status === 200) return r;
    if (status === 409) continue;
    const lista = datos?.detalles ?? datos?.errores;
    const detalle = Array.isArray(lista) ? `: ${lista.join('; ')}` : '';
    throw new ErrorApi(status, `La API rechazó el cambio (${status})${detalle}`);
  }
  throw new ErrorApi(409, 'Hubo muchos cambios al mismo tiempo. Probá de nuevo.');
}

/** Link para abrir la salida en la app (el mismo que arma "Compartir"). */
export const linkDeSalida = (token) => `${BASE}/?s=${token}`;

/** @returns {Promise<{ token: string, salida: object, version: number }>} */
export async function crearSalida(salida) {
  const { status, datos } = await pedir('POST', '/salidas', { salida });
  if (status !== 201) throw new ErrorApi(status, `No se pudo crear la salida (la API respondió ${status}).`);
  return datos;
}

/** calcular() hecho en el servidor: totales, una línea por persona, transferencias y validación. */
export async function obtenerResultado(token) {
  const { status, datos } = await pedir('GET', `/salidas/${encodeURIComponent(token)}/resultado`);
  if (status === 404) throw new ErrorApi(404, 'No encontré esa salida. ¿La borraron o el link cambió?');
  if (status !== 200) throw new ErrorApi(status, `La API respondió ${status}.`);
  return datos;
}
