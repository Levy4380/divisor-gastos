import { existsSync } from 'node:fs';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';

/**
 * Sirve el front compilado (web/dist) desde la misma app que la API, así todo
 * corre en un solo servicio y dominio: el front llama a /api en el mismo origen,
 * sin VITE_API_URL ni CORS.
 *
 * - Archivos que existen (index.html, assets/…): se devuelven tal cual.
 * - Cualquier otro GET que no sea /api ni /up: index.html (la app maneja ?s=TOKEN).
 * - Rutas de /api que no existen siguen respondiendo el 404 en JSON de la API.
 *
 * Devuelve false si la carpeta no existe (ej: build solo de la API), y no registra nada.
 */
export function servirFront(app: Hono, dir: string): boolean {
  if (!existsSync(dir)) return false;

  app.use('/*', serveStatic({ root: dir }));

  const indice = serveStatic({ path: `${dir}/index.html` });
  app.get('*', (c, next) => {
    const ruta = c.req.path;
    if (ruta === '/api' || ruta.startsWith('/api/') || ruta === '/up') return next();
    return indice(c, next);
  });

  return true;
}
