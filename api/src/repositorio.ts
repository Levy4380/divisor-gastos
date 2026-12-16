import { createHash, randomBytes } from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { Salida } from '@divisor/logica';
import type { Db } from './db';

/** 24 bytes aleatorios → 32 caracteres base64url. */
export function nuevoToken(): string {
  return randomBytes(24).toString('base64url');
}

export const FORMATO_TOKEN = /^[A-Za-z0-9_-]{32}$/;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface Guardada {
  salida: Salida;
  version: number;
  actualizadaEn: string;
}

export type ResultadoActualizar =
  | { estado: 'ok'; guardada: Guardada }
  | { estado: 'conflicto'; actual: Guardada }
  | { estado: 'no-existe' };

export interface Repositorio {
  crear(salida: Salida): Promise<{ token: string } & Guardada>;
  obtener(token: string): Promise<Guardada | null>;
  /** Guarda solo si nadie la cambió desde `versionEsperada` (control optimista). */
  actualizar(token: string, versionEsperada: number, salida: Salida): Promise<ResultadoActualizar>;
}

// ---------- MySQL ----------

interface Fila extends RowDataPacket {
  datos: Salida | string;
  version: number;
  actualizada_en: Date;
}

const aGuardada = (f: Fila): Guardada => ({
  // mysql2 ya parsea las columnas JSON de MySQL; por las dudas se acepta texto.
  salida: typeof f.datos === 'string' ? (JSON.parse(f.datos) as Salida) : f.datos,
  version: f.version,
  actualizadaEn: new Date(f.actualizada_en).toISOString(),
});

const SELECT = 'SELECT datos, version, actualizada_en FROM salidas WHERE token_hash = ?';

export function crearRepositorioMysql(db: Db): Repositorio {
  const obtener = async (token: string) => {
    const [filas] = await db.query<Fila[]>(SELECT, [hashToken(token)]);
    return filas[0] ? aGuardada(filas[0]) : null;
  };

  return {
    obtener,

    async crear(salida) {
      const token = nuevoToken();
      await db.query('INSERT INTO salidas (token_hash, datos) VALUES (?, ?)', [hashToken(token), JSON.stringify(salida)]);
      const guardada = await obtener(token);
      return { token, ...guardada! };
    },

    async actualizar(token, versionEsperada, salida) {
      const hash = hashToken(token);
      // UPDATE + SELECT en la misma transacción: el lock de fila asegura leer exactamente lo que se guardó.
      const con = await db.getConnection();
      try {
        await con.beginTransaction();
        const [res] = await con.query<ResultSetHeader>(
          `UPDATE salidas
              SET datos = ?, version = version + 1, actualizada_en = CURRENT_TIMESTAMP(3)
            WHERE token_hash = ? AND version = ?`,
          [JSON.stringify(salida), hash, versionEsperada],
        );
        const [filas] = await con.query<Fila[]>(SELECT, [hash]);
        await con.commit();
        if (!filas[0]) return { estado: 'no-existe' };
        return res.affectedRows === 1
          ? { estado: 'ok', guardada: aGuardada(filas[0]) }
          : { estado: 'conflicto', actual: aGuardada(filas[0]) };
      } catch (e) {
        await con.rollback();
        throw e;
      } finally {
        con.release();
      }
    },
  };
}

// ---------- En memoria (desarrollo sin base y tests) ----------

export function crearRepositorioMemoria(): Repositorio & { hashes(): string[] } {
  const datos = new Map<string, { salida: string; version: number; actualizadaEn: string }>();
  const leer = (hash: string): Guardada | null => {
    const d = datos.get(hash);
    return d ? { salida: JSON.parse(d.salida) as Salida, version: d.version, actualizadaEn: d.actualizadaEn } : null;
  };

  return {
    hashes: () => [...datos.keys()],
    async crear(salida) {
      const token = nuevoToken();
      datos.set(hashToken(token), { salida: JSON.stringify(salida), version: 1, actualizadaEn: new Date().toISOString() });
      return { token, ...leer(hashToken(token))! };
    },
    async obtener(token) {
      return leer(hashToken(token));
    },
    async actualizar(token, versionEsperada, salida) {
      const hash = hashToken(token);
      const actual = datos.get(hash);
      if (!actual) return { estado: 'no-existe' };
      if (actual.version !== versionEsperada) return { estado: 'conflicto', actual: leer(hash)! };
      datos.set(hash, { salida: JSON.stringify(salida), version: actual.version + 1, actualizadaEn: new Date().toISOString() });
      return { estado: 'ok', guardada: leer(hash)! };
    },
  };
}
