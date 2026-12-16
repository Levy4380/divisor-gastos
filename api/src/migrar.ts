import { crearDb } from './db';
import { migrar } from './migraciones';

// Deploy command en Laravel Cloud: `npm run migrar` (necesita DATABASE_URL).
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL');
  process.exit(1);
}
const db = await crearDb({ url });
const aplicadas = await migrar(db);
console.log(aplicadas.length ? `Migraciones aplicadas: ${aplicadas.join(', ')}` : 'Sin migraciones pendientes');
await db.cerrar();
