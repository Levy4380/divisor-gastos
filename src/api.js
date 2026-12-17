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
 * `cambio(salida)` devuelve `{ salida }` o `{ error }`.
 */
export async function modificarSalida(token, cambio, intentos = 4) {
  for (let i = 0; i < intentos; i++) {
    const { salida, version } = await obtenerSalida(token);
    const r = cambio(salida);
    if (r.error) return r;
    const { status, datos } = await pedir('PUT', `/salidas/${encodeURIComponent(token)}`, { version, salida: r.salida });
    if (status === 200) return r;
    if (status === 409) continue;
    const detalle = Array.isArray(datos?.errores) ? `: ${datos.errores.join('; ')}` : '';
    throw new ErrorApi(status, `La API rechazó el cambio (${status})${detalle}`);
  }
  throw new ErrorApi(409, 'Hubo muchos cambios al mismo tiempo. Probá de nuevo.');
}
