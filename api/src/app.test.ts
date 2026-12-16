import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { salidaEjemplo, type Salida } from '@divisor/logica';
import { crearApp } from './app';
import { crearDb, type Db } from './db';
import { migrar } from './migraciones';
import { crearRepositorio } from './repositorio';

let db: Db;
let app: ReturnType<typeof crearApp>;
const lineas: string[] = [];

beforeAll(async () => {
  db = await crearDb(); // PGlite en memoria
  await migrar(db);
  app = crearApp({ repo: crearRepositorio(db), registrar: (l) => lineas.push(l) });
});
afterAll(() => db.cerrar());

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

describe('API de salidas', () => {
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
    const { rows } = await db.query<{ token_hash: string }>('SELECT token_hash FROM salidas');
    expect(rows.some((r) => r.token_hash === c.token)).toBe(false);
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
});
