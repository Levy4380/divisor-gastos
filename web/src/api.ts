import type { Salida } from '@divisor/logica';

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export interface Guardada {
  salida: Salida;
  version: number;
  actualizadaEn: string;
}

export class ErrorApi extends Error {
  estado: number;
  detalles: string[];
  /** Cuerpo completo de la respuesta (en un 409 trae lo guardado). */
  datos: unknown;
  constructor(estado: number, mensaje: string, detalles: string[] = [], datos?: unknown) {
    super(mensaje);
    this.estado = estado;
    this.detalles = detalles;
    this.datos = datos;
  }
}

async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${BASE}/api${ruta}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ErrorApi(0, 'Sin conexión con el servidor');
  }
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(r.status, cuerpo.error ?? `Error ${r.status}`, cuerpo.detalles ?? [], cuerpo);
  return cuerpo as T;
}

export const api = {
  /** Despierta al bot de WhatsApp y espera a que se conecte (hasta ~30 s). Falla con el motivo si no conecta. */
  despertarBot: () => pedir<{ activo: true; mensaje: string }>('/bot/despertar', { method: 'POST' }),

  crear: (salida: Salida) =>
    pedir<Guardada & { token: string }>('/salidas', { method: 'POST', body: JSON.stringify({ salida }) }),

  obtener: (token: string) => pedir<Guardada>(`/salidas/${token}`),

  /** Devuelve 'conflicto' con lo guardado si otra persona la cambió antes. */
  async guardar(
    token: string,
    version: number,
    salida: Salida,
  ): Promise<{ tipo: 'ok'; guardada: Guardada } | { tipo: 'conflicto'; actual: Guardada }> {
    try {
      const guardada = await pedir<Guardada>(`/salidas/${token}`, {
        method: 'PUT',
        body: JSON.stringify({ version, salida }),
      });
      return { tipo: 'ok', guardada };
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 409) {
        const { salida: s, version: v, actualizadaEn } = e.datos as Guardada;
        return { tipo: 'conflicto', actual: { salida: s, version: v, actualizadaEn } };
      }
      throw e;
    }
  },
};
