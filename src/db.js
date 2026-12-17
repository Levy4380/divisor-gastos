import mysql from 'mysql2/promise';

/**
 * Usa la misma base que la API (`divisor_gastos`). Las tablas del bot llevan prefijo `wa_`
 * y se crean solas al arrancar, así no se mezclan con las migraciones de la rama main.
 */
export const pool = mysql.createPool({
  uri: process.env.DATABASE_URL,
  connectionLimit: 4,
  timezone: 'Z',
});

export async function prepararTablas() {
  await pool.query(`CREATE TABLE IF NOT EXISTS wa_auth (
    clave VARCHAR(255) NOT NULL PRIMARY KEY,
    valor LONGTEXT NOT NULL,
    actualizada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
  ) DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS wa_chats (
    chat_jid VARCHAR(128) NOT NULL PRIMARY KEY,
    token VARCHAR(64) NOT NULL,
    vinculado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) DEFAULT CHARSET=utf8mb4`);
}

/** Token de la salida vinculada a un chat (grupo o privado), o null. */
export async function tokenDelChat(jid) {
  const [filas] = await pool.query('SELECT token FROM wa_chats WHERE chat_jid = ?', [jid]);
  return filas[0]?.token ?? null;
}

export async function vincularChat(jid, token) {
  await pool.query(
    'INSERT INTO wa_chats (chat_jid, token) VALUES (?, ?) ON DUPLICATE KEY UPDATE token = VALUES(token), vinculado_en = CURRENT_TIMESTAMP(3)',
    [jid, token],
  );
}

/** Desvincula el chat. Devuelve true si tenía una salida vinculada. */
export async function desvincularChat(jid) {
  const [r] = await pool.query('DELETE FROM wa_chats WHERE chat_jid = ?', [jid]);
  return r.affectedRows > 0;
}
