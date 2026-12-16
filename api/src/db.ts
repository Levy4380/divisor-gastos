import mysql from 'mysql2/promise';

/**
 * Pool de MySQL. Laravel Cloud inyecta DATABASE_URL (mysql://…) al adjuntar una base.
 * Las fechas se manejan en UTC.
 */
export type Db = mysql.Pool;

export function crearDb(url: string): Db {
  return mysql.createPool({ uri: url, connectionLimit: 5, timezone: 'Z' });
}
