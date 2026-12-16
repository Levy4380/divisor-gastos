import { serve } from '@hono/node-server';
import { crearApp } from './app';
import { crearDb } from './db';
import { migrar } from './migraciones';
import { crearRepositorio } from './repositorio';

const url = process.env.DATABASE_URL;
const db = await crearDb({ url, carpetaLocal: url ? undefined : './.datos' });

// En desarrollo (PGlite) se migra solo. En producción se corre `npm run migrar` como deploy command.
if (!url) {
  const aplicadas = await migrar(db);
  if (aplicadas.length) console.log('Migraciones aplicadas:', aplicadas.join(', '));
}

const origenes = (process.env.CORS_ORIGENES ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = crearApp({ repo: crearRepositorio(db), origenes, registrar: (l) => console.log(l) });
const puerto = Number(process.env.PORT) || 8787;

// Sin hostname: escucha en IPv4 e IPv6 (Laravel Cloud prueba por IPv6).
const servidor = serve({ fetch: app.fetch, port: puerto }, () => {
  console.log(`API escuchando en el puerto ${puerto}${url ? '' : ' (PGlite local en api/.datos)'}`);
});

process.on('SIGTERM', () => {
  servidor.close(async () => {
    await db.cerrar();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 25_000).unref();
});
