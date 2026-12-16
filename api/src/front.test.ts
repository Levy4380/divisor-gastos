import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crearApp } from './app';
import { servirFront } from './front';
import { crearRepositorioMemoria } from './repositorio';

function appConFront() {
  // serveStatic resuelve relativo a la carpeta actual, como en producción.
  const dir = mkdtempSync(join(tmpdir(), 'divisor-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Divisor</title>');
  writeFileSync(join(dir, 'assets', 'app.js'), 'console.log("hola")');
  const app = crearApp({ repo: crearRepositorioMemoria() });
  expect(servirFront(app, relative(process.cwd(), dir))).toBe(true);
  return app;
}

describe('front servido desde la misma app', () => {
  it('devuelve index.html en la raíz y en rutas de la app', async () => {
    const app = appConFront();
    for (const ruta of ['/', '/?s=abc', '/cualquier/cosa']) {
      const res = await app.request(ruta);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('<title>Divisor</title>');
    }
  });

  it('devuelve los archivos estáticos', async () => {
    const res = await appConFront().request('/assets/app.js');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('hola');
  });

  it('no tapa la API: /up responde y una ruta de /api inexistente sigue en 404 JSON', async () => {
    const app = appConFront();
    expect(await (await app.request('/up')).text()).toBe('ok');
    const res = await app.request('/api/no-existe');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'No existe' });
  });

  it('si no hay front compilado no registra nada', () => {
    const app = crearApp({ repo: crearRepositorioMemoria() });
    expect(servirFront(app, 'no/existe')).toBe(false);
  });
});
