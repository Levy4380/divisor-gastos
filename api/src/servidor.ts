import { serve } from '@hono/node-server';
import { crearApp } from './app';
import { crearDb } from './db';
import { servirFront } from './front';
import { migrar } from './migraciones';
import { crearRepositorioMemoria, crearRepositorioMysql, type Repositorio } from './repositorio';

const url = process.env.DATABASE_URL;
const produccion = process.env.NODE_ENV === 'production';
const db = url ? crearDb(url) : null;

let repo: Repositorio;
if (db) {
  // En desarrollo se migra solo. En producción se corre `npm run migrar` como deploy command.
  if (!produccion) {
    const aplicadas = await migrar(db);
    if (aplicadas.length) console.log('Migraciones aplicadas:', aplicadas.join(', '));
  }
  repo = crearRepositorioMysql(db);
} else {
  if (produccion) {
    console.error('Falta DATABASE_URL');
    process.exit(1);
  }
  console.warn('Sin DATABASE_URL: usando datos en memoria (se pierden al reiniciar).');
  repo = crearRepositorioMemoria();
}

const origenes = (process.env.CORS_ORIGENES ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = crearApp({ repo, origenes, registrar: (l) => console.log(l), urlBot: process.env.BOT_URL || undefined });

// El front compilado se sirve desde la misma app (un solo servicio en Laravel Cloud).
// Se busca relativo a la carpeta desde la que se arranca (la raíz del repo).
const dirWeb = process.env.WEB_DIR ?? 'web/dist';
if (servirFront(app, dirWeb)) console.log(`Sirviendo el front desde ${dirWeb}`);

const puerto = Number(process.env.PORT) || 8787;

// Sin hostname: escucha en IPv4 e IPv6 (Laravel Cloud prueba por IPv6).
const servidor = serve({ fetch: app.fetch, port: puerto }, () => {
  console.log(`API escuchando en el puerto ${puerto}`);
});

process.on('SIGTERM', () => {
  servidor.close(async () => {
    await db?.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 25_000).unref();
});
