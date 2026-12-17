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
  await prepararTablaParticipantes();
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

/**
 * Qué participante es cada persona de WhatsApp, por salida. Una persona puede aparecer con
 * más de un id (número y LID), así que se guarda una fila por id.
 */
export async function prepararTablaParticipantes() {
  await pool.query(`CREATE TABLE IF NOT EXISTS wa_participantes (
    token VARCHAR(64) NOT NULL,
    usuario VARCHAR(128) NOT NULL,
    participante_id VARCHAR(100) NOT NULL,
    vinculado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (token, usuario)
  ) DEFAULT CHARSET=utf8mb4`);
}

/**
 * Ids de participante vinculados a cualquiera de los JIDs de esa persona, del más nuevo al más viejo.
 * También busca por la parte de usuario sola, que es como se guardaba antes.
 */
export async function participantesDe(token, usuarios) {
  if (!usuarios.length) return [];
  const claves = [...new Set([...usuarios, ...usuarios.map((u) => u.split('@')[0])])];
  const [filas] = await pool.query(
    'SELECT participante_id FROM wa_participantes WHERE token = ? AND usuario IN (?) ORDER BY vinculado_en DESC',
    [token, claves],
  );
  return filas.map((f) => f.participante_id);
}

export async function vincularParticipante(token, usuarios, participanteId) {
  for (const usuario of usuarios) {
    await pool.query(
      `INSERT INTO wa_participantes (token, usuario, participante_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE participante_id = VALUES(participante_id), vinculado_en = CURRENT_TIMESTAMP(3)`,
      [token, usuario, participanteId],
    );
  }
}

/** Todos los vínculos de una salida: [{ usuario: JID, participanteId }]. */
export async function vinculosDeSalida(token) {
  const [filas] = await pool.query(
    "SELECT usuario, participante_id FROM wa_participantes WHERE token = ? AND usuario LIKE '%@%' ORDER BY vinculado_en DESC",
    [token],
  );
  return filas.map((f) => ({ usuario: f.usuario, participanteId: f.participante_id }));
}
