import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { salidaEjemplo, type Salida } from '@divisor/logica';
import type { RowDataPacket } from 'mysql2/promise';
import { crearApp } from './app';
import { crearDb, type Db } from './db';
import { migrar } from './migraciones';
import { crearRepositorioMemoria, crearRepositorioMysql, type Repositorio } from './repositorio';

/**
 * La suite corre siempre contra el repositorio en memoria y, si está TEST_DATABASE_URL
 * (ej: mysql://divisor:divisor@127.0.0.1:3306/divisor_test), también contra MySQL real.
 */
const URL_MYSQL = process.env.TEST_DATABASE_URL;
const destinos = ['memoria', ...(URL_MYSQL ? ['mysql'] : [])] as const;

describe.each(destinos)('API de salidas (%s)', (destino) => {
let db: Db | null = null;
let repo: Repositorio;
let app: ReturnType<typeof crearApp>;
const lineas: string[] = [];
let hashes: () => Promise<string[]>;

beforeAll(async () => {
  if (destino === 'mysql') {
    db = crearDb(URL_MYSQL!);
    await db.query('DROP TABLE IF EXISTS salidas, migraciones');
    await migrar(db);
    expect(await migrar(db)).toEqual([]); // idempotente
    repo = crearRepositorioMysql(db);
    hashes = async () => (await db!.query<RowDataPacket[]>('SELECT token_hash FROM salidas'))[0].map((f) => f.token_hash as string);
  } else {
    const mem = crearRepositorioMemoria();
    repo = mem;
    hashes = async () => mem.hashes();
  }
  app = crearApp({ repo, registrar: (l) => lineas.push(l) });
});
afterAll(async () => {
  await db?.end();
});

const pedir = (metodo: string, ruta: string, cuerpo?: unknown) =>
  app.request(ruta, {
    method: metodo,
    headers: cuerpo ? { 'Content-Type': 'application/json' } : {},
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const leer = async (r: Response): Promise<any> => r.json();

async function crear(salida: Salida = salidaEjemplo()) {
  const r = await pedir('POST', '/api/salidas', { salida });
  expect(r.status).toBe(201);
  return (await r.json()) as { token: string; version: number; salida: Salida };
}

  it('/up responde', async () => {
    expect((await pedir('GET', '/up')).status).toBe(200);
  });

  it('crea una salida y devuelve un token secreto', async () => {
    const c = await crear();
    expect(c.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(c.version).toBe(1);
  });

  it('el token no se guarda en claro', async () => {
    const c = await crear();
    const hs = await hashes();
    expect(hs.length).toBeGreaterThan(0);
    expect(hs.includes(c.token)).toBe(false);
  });

  it('la lee con el token', async () => {
    const c = await crear();
    const r = await pedir('GET', `/api/salidas/${c.token}`);
    expect(r.status).toBe(200);
    const g = await leer(r);
    expect(g.salida.nombre).toBe('Patagonia Puerto Madero');
    expect(r.headers.get('cache-control')).toBe('no-store');
  });

  it('un token inexistente o mal formado da 404', async () => {
    expect((await pedir('GET', `/api/salidas/${'a'.repeat(32)}`)).status).toBe(404);
    expect((await pedir('GET', '/api/salidas/corto')).status).toBe(404);
  });

  it('actualiza con la versión correcta y sube la versión', async () => {
    const c = await crear();
    const s = { ...c.salida, nombre: 'Cambiada' };
    const r = await pedir('PUT', `/api/salidas/${c.token}`, { version: 1, salida: s });
    expect(r.status).toBe(200);
    expect((await leer(r)).version).toBe(2);
  });

  it('con una versión vieja devuelve 409 y lo que hay guardado', async () => {
    const c = await crear();
    await pedir('PUT', `/api/salidas/${c.token}`, { version: 1, salida: { ...c.salida, nombre: 'Primero' } });
    const r = await pedir('PUT', `/api/salidas/${c.token}`, { version: 1, salida: { ...c.salida, nombre: 'Segundo' } });
    expect(r.status).toBe(409);
    const actual = await leer(r);
    expect(actual.version).toBe(2);
    expect(actual.salida.nombre).toBe('Primero');
  });

  it('rechaza datos con forma inválida', async () => {
    const malo = { ...salidaEjemplo(), gastos: [{ ...salidaEjemplo().gastos[0], precioUnitario: 9.5 }] };
    const r = await pedir('POST', '/api/salidas', { salida: malo });
    expect(r.status).toBe(400);
  });

  it('rechaza referencias a participantes inexistentes', async () => {
    const s = salidaEjemplo();
    s.gastos[0].asignados = ['fantasma'];
    expect((await pedir('POST', '/api/salidas', { salida: s })).status).toBe(400);
  });

  it('no deja guardar como finalizada una salida con gastos sin precio', async () => {
    const c = await crear();
    const s = { ...c.salida, estado: 'finalizada' as const };
    s.gastos = s.gastos.map((g, i) => (i === 0 ? { ...g, precioUnitario: null } : g));
    const r = await pedir('PUT', `/api/salidas/${c.token}`, { version: 1, salida: s });
    expect(r.status).toBe(422);
  });

  it('calcula el resultado en el servidor (caso de referencia)', async () => {
    const c = await crear();
    const r = await leer(await pedir('GET', `/api/salidas/${c.token}/resultado`));
    expect(r.totalConsumido).toBe(14798200);
    const fer = r.lineas.find((l: { nombre: string }) => l.nombre === 'Fer');
    expect(fer.consumido).toBe(3349700);
  });

  it('el log no muestra tokens', async () => {
    const c = await crear();
    await pedir('GET', `/api/salidas/${c.token}`);
    expect(lineas.join('\n')).not.toContain(c.token);
  });

  it('dos guardados simultáneos con la misma versión: uno gana y el otro recibe 409', async () => {
    const c = await crear();
    const [a, b] = await Promise.all([
      pedir('PUT', `/api/salidas/${c.token}`, { version: 1, salida: { ...c.salida, nombre: 'A' } }),
      pedir('PUT', `/api/salidas/${c.token}`, { version: 1, salida: { ...c.salida, nombre: 'B' } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const final = await leer(await pedir('GET', `/api/salidas/${c.token}`));
    expect(final.version).toBe(2);
  });
});
