import type { RowDataPacket } from 'mysql2/promise';
import type { Db } from './db';

/**
 * Migraciones en orden. Nunca editar una ya publicada: agregar una nueva al final.
 * En MySQL cada DDL hace commit implícito, por eso cada migración debe ser una sola sentencia
 * o tolerar quedar a medias (IF NOT EXISTS).
 */
const MIGRACIONES: { nombre: string; sql: string }[] = [
  {
    nombre: '001_salidas',
    sql: `
      CREATE TABLE IF NOT EXISTS salidas (
        -- sha256 (hex) del token secreto: el token nunca se guarda en claro.
        token_hash      CHAR(64) NOT NULL PRIMARY KEY,
        datos           JSON NOT NULL,
        version         INT UNSIGNED NOT NULL DEFAULT 1,
        creada_en       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        actualizada_en  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `,
  },
];

export async function migrar(db: Db): Promise<string[]> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS migraciones (
      nombre VARCHAR(100) NOT NULL PRIMARY KEY,
      aplicada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  const [filas] = await db.query<RowDataPacket[]>('SELECT nombre FROM migraciones');
  const hechas = new Set(filas.map((f) => f.nombre as string));
  const aplicadas: string[] = [];

  for (const m of MIGRACIONES) {
    if (hechas.has(m.nombre)) continue;
    await db.query(m.sql);
    await db.query('INSERT INTO migraciones (nombre) VALUES (?)', [m.nombre]);
    aplicadas.push(m.nombre);
  }
  return aplicadas;
}
