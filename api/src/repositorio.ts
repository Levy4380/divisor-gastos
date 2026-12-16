import { createHash, randomBytes } from 'node:crypto';
import type { Salida } from '@divisor/logica';
import type { Db } from './db';

/** 24 bytes aleatorios → 32 caracteres base64url. */
export function nuevoToken(): string {
  return randomBytes(24).toString('base64url');
}

export const FORMATO_TOKEN = /^[A-Za-z0-9_-]{32}$/;

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface Guardada {
  salida: Salida;
  version: number;
  actualizadaEn: string;
}

type Fila = { datos: Salida; version: number; actualizada_en: Date | string };

const aGuardada = (f: Fila): Guardada => ({
  salida: f.datos,
  version: f.version,
  actualizadaEn: new Date(f.actualizada_en).toISOString(),
});

export function crearRepositorio(db: Db) {
  return {
    async crear(salida: Salida): Promise<{ token: string } & Guardada> {
      const token = nuevoToken();
      const { rows } = await db.query<Fila>(
        `INSERT INTO salidas (token_hash, datos) VALUES ($1, $2::jsonb)
         RETURNING datos, version, actualizada_en`,
        [hash(token), JSON.stringify(salida)],
      );
      return { token, ...aGuardada(rows[0]) };
    },

    async obtener(token: string): Promise<Guardada | null> {
      const { rows } = await db.query<Fila>(
        'SELECT datos, version, actualizada_en FROM salidas WHERE token_hash = $1',
        [hash(token)],
      );
      return rows[0] ? aGuardada(rows[0]) : null;
    },

    /**
     * Guarda solo si nadie la cambió desde `versionEsperada` (control optimista).
     * Devuelve 'conflicto' con la versión actual si otro la modificó antes.
     */
    async actualizar(
      token: string,
      versionEsperada: number,
      salida: Salida,
    ): Promise<{ estado: 'ok'; guardada: Guardada } | { estado: 'conflicto'; actual: Guardada } | { estado: 'no-existe' }> {
      const { rows } = await db.query<Fila>(
        `UPDATE salidas
            SET datos = $1::jsonb, version = version + 1, actualizada_en = now()
          WHERE token_hash = $2 AND version = $3
         RETURNING datos, version, actualizada_en`,
        [JSON.stringify(salida), hash(token), versionEsperada],
      );
      if (rows[0]) return { estado: 'ok', guardada: aGuardada(rows[0]) };
      const actual = await this.obtener(token);
      return actual ? { estado: 'conflicto', actual } : { estado: 'no-existe' };
    },
  };
}

export type Repositorio = ReturnType<typeof crearRepositorio>;
