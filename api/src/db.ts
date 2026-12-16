/**
 * Acceso mínimo a Postgres. En producción usa `pg` con DATABASE_URL (Laravel Cloud la inyecta
 * al adjuntar una base). Sin DATABASE_URL usa PGlite (Postgres embebido) para desarrollo y tests.
 */
export interface Consulta {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Db extends Consulta {
  /** Corre `fn` en una transacción sobre una sola conexión. */
  transaccion<R>(fn: (tx: Consulta) => Promise<R>): Promise<R>;
  cerrar(): Promise<void>;
}

export async function crearDb(opciones: { url?: string; carpetaLocal?: string } = {}): Promise<Db> {
  if (opciones.url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: opciones.url, max: 5 });
    return {
      query: async <T>(sql: string, params?: unknown[]) => ({ rows: (await pool.query(sql, params)).rows as T[] }),
      transaccion: async (fn) => {
        const cliente = await pool.connect();
        try {
          await cliente.query('BEGIN');
          const r = await fn({
            query: async <T>(sql: string, params?: unknown[]) => ({ rows: (await cliente.query(sql, params)).rows as T[] }),
          });
          await cliente.query('COMMIT');
          return r;
        } catch (e) {
          await cliente.query('ROLLBACK');
          throw e;
        } finally {
          cliente.release();
        }
      },
      cerrar: () => pool.end(),
    };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  // Sin carpeta: base en memoria (tests).
  const lite = new PGlite(opciones.carpetaLocal);
  return {
    query: async <T>(sql: string, params?: unknown[]) => ({ rows: (await lite.query<T>(sql, params)).rows }),
    transaccion: (fn) =>
      lite.transaction((tx) =>
        fn({ query: async <T>(sql: string, params?: unknown[]) => ({ rows: (await tx.query<T>(sql, params)).rows }) }),
      ),
    cerrar: () => lite.close(),
  };
}
