import { BufferJSON, initAuthCreds, proto } from 'baileys';
import { pool } from './db.js';

/**
 * Igual que useMultiFileAuthState de Baileys, pero guardando la sesión en MySQL
 * (tabla `wa_auth`), porque el disco de Laravel Cloud se borra en cada deploy.
 */
export async function useMySQLAuthState() {
  const leerVarias = async (claves) => {
    if (!claves.length) return new Map();
    const [filas] = await pool.query('SELECT clave, valor FROM wa_auth WHERE clave IN (?)', [claves]);
    return new Map(filas.map((f) => [f.clave, JSON.parse(f.valor, BufferJSON.reviver)]));
  };

  const escribir = (clave, dato) =>
    pool.query('INSERT INTO wa_auth (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)', [
      clave,
      JSON.stringify(dato, BufferJSON.replacer),
    ]);

  const creds = (await leerVarias(['creds'])).get('creds') ?? initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (tipo, ids) => {
          const encontradas = await leerVarias(ids.map((id) => `${tipo}-${id}`));
          const datos = {};
          for (const id of ids) {
            let valor = encontradas.get(`${tipo}-${id}`);
            if (valor && tipo === 'app-state-sync-key') valor = proto.Message.AppStateSyncKeyData.fromObject(valor);
            if (valor !== undefined && valor !== null) datos[id] = valor;
          }
          return datos;
        },
        set: async (datos) => {
          const conexion = await pool.getConnection();
          try {
            await conexion.beginTransaction();
            for (const tipo in datos) {
              for (const id in datos[tipo]) {
                const valor = datos[tipo][id];
                const clave = `${tipo}-${id}`;
                if (valor) {
                  await conexion.query(
                    'INSERT INTO wa_auth (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)',
                    [clave, JSON.stringify(valor, BufferJSON.replacer)],
                  );
                } else {
                  await conexion.query('DELETE FROM wa_auth WHERE clave = ?', [clave]);
                }
              }
            }
            await conexion.commit();
          } catch (e) {
            await conexion.rollback();
            throw e;
          } finally {
            conexion.release();
          }
        },
      },
    },
    guardarCreds: () => escribir('creds', creds),
    /** Borra toda la sesión (cuando WhatsApp desvincula el número). */
    borrarSesion: () => pool.query('DELETE FROM wa_auth'),
  };
}
