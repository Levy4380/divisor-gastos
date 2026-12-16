import type { Db } from './db';

/**
 * Migraciones en orden. Nunca editar una ya publicada: agregar una nueva al final.
 */
const MIGRACIONES: { nombre: string; sql: string }[] = [
  {
    nombre: '001_salidas',
    sql: `
      CREATE TABLE salidas (
        -- sha256 del token secreto: el token nunca se guarda en claro.
        token_hash      text PRIMARY KEY,
        datos           jsonb NOT NULL,
        version         integer NOT NULL DEFAULT 1,
        creada_en       timestamptz NOT NULL DEFAULT now(),
        actualizada_en  timestamptz NOT NULL DEFAULT now()
      );
    `,
  },
];

export async function migrar(db: Db): Promise<string[]> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS migraciones (
      nombre text PRIMARY KEY,
      aplicada_en timestamptz NOT NULL DEFAULT now()
    )
  `);
  const { rows } = await db.query<{ nombre: string }>('SELECT nombre FROM migraciones');
  const hechas = new Set(rows.map((r) => r.nombre));
  const aplicadas: string[] = [];

  for (const m of MIGRACIONES) {
    if (hechas.has(m.nombre)) continue;
    await db.transaccion(async (tx) => {
      await tx.query(m.sql);
      await tx.query('INSERT INTO migraciones (nombre) VALUES ($1)', [m.nombre]);
    });
    aplicadas.push(m.nombre);
  }
  return aplicadas;
}
