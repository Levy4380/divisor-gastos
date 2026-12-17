import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { calcular, validar } from '@divisor/logica';
import { validarForma } from '@divisor/logica/esquema';
import { FORMATO_TOKEN, type Repositorio } from './repositorio';

export interface OpcionesApp {
  repo: Repositorio;
  /** Orígenes permitidos para CORS. Vacío = solo mismo origen. */
  origenes?: string[];
  registrar?: (linea: string) => void;
  /** URL del worker de WhatsApp (BOT_URL). Sin ella, "Activar bot" responde que no está configurado. */
  urlBot?: string;
  /** Para los tests: reemplaza a fetch en el pedido al worker. */
  pedirBot?: typeof fetch;
}

export function crearApp({ repo, origenes = [], registrar = () => {}, urlBot, pedirBot = fetch }: OpcionesApp) {
  const app = new Hono();

  // Log sin tokens: la URL se registra con el token enmascarado.
  app.use('*', async (c, next) => {
    const inicio = Date.now();
    await next();
    const ruta = c.req.path.replace(/\/salidas\/[^/]+/, '/salidas/***');
    registrar(`${c.req.method} ${ruta} ${c.res.status} ${Date.now() - inicio}ms`);
  });

  app.get('/up', (c) => c.text('ok'));

  const api = new Hono();
  if (origenes.length) api.use('*', cors({ origin: origenes, allowMethods: ['GET', 'POST', 'PUT'], maxAge: 600 }));
  api.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  api.use('*', bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ error: 'El cuerpo es demasiado grande' }, 413) }));

  const leerJson = async (c: Context): Promise<unknown> => {
    try {
      return await c.req.json();
    } catch {
      return undefined;
    }
  };

  const formaInvalida = (c: Context, errores: string[]) => c.json({ error: 'Datos inválidos', detalles: errores }, 400);

  /** No se puede guardar como finalizada una salida que no pasa las validaciones. */
  const finalizacionInvalida = (c: Context, salida: Parameters<typeof validar>[0]) => {
    if (salida.estado !== 'finalizada') return null;
    const { errores } = validar(salida);
    return errores.length ? c.json({ error: 'No se puede finalizar', detalles: errores }, 422) : null;
  };

  // Crear una salida → devuelve el token secreto (es lo único que da acceso).
  api.post('/salidas', async (c) => {
    const cuerpo = (await leerJson(c)) as { salida?: unknown } | undefined;
    const r = validarForma(cuerpo?.salida);
    if (!r.ok) return formaInvalida(c, r.errores);
    const fin = finalizacionInvalida(c, r.salida);
    if (fin) return fin;
    const creada = await repo.crear(r.salida);
    return c.json(creada, 201);
  });

  // Cualquier token con formato inválido se trata igual que uno inexistente.
  api.use('/salidas/:token/*', async (c, next) => {
    if (!FORMATO_TOKEN.test(c.req.param('token'))) return c.json({ error: 'No existe' }, 404);
    await next();
  });
  api.use('/salidas/:token', async (c, next) => {
    if (!FORMATO_TOKEN.test(c.req.param('token'))) return c.json({ error: 'No existe' }, 404);
    await next();
  });

  api.get('/salidas/:token', async (c) => {
    const g = await repo.obtener(c.req.param('token'));
    return g ? c.json(g) : c.json({ error: 'No existe' }, 404);
  });

  api.put('/salidas/:token', async (c) => {
    const cuerpo = (await leerJson(c)) as { salida?: unknown; version?: unknown } | undefined;
    if (!Number.isInteger(cuerpo?.version)) return formaInvalida(c, ['version: requerida']);
    const r = validarForma(cuerpo?.salida);
    if (!r.ok) return formaInvalida(c, r.errores);
    const fin = finalizacionInvalida(c, r.salida);
    if (fin) return fin;

    const res = await repo.actualizar(c.req.param('token'), cuerpo!.version as number, r.salida);
    if (res.estado === 'no-existe') return c.json({ error: 'No existe' }, 404);
    if (res.estado === 'conflicto') return c.json({ error: 'Otra persona la modificó', ...res.actual }, 409);
    return c.json(res.guardada);
  });

  // "Activar bot": despierta al worker de WhatsApp (si está hibernado) y espera a que se conecte.
  // Lo hace el servidor para que el navegador no hable con otro dominio (CORS) y no vea la URL del worker.
  api.post('/bot/despertar', async (c) => {
    if (!urlBot) return c.json({ activo: false, error: 'El bot no está configurado.' }, 503);
    try {
      const r = await pedirBot(`${urlBot.replace(/\/+$/, '')}/despertar`, { signal: AbortSignal.timeout(35_000) });
      const datos = (await r.json().catch(() => ({}))) as { activo?: boolean; mensaje?: string };
      if (r.ok && datos.activo) return c.json({ activo: true, mensaje: datos.mensaje ?? 'Bot activo' });
      return c.json({ activo: false, error: datos.mensaje ?? 'El bot no se pudo conectar.' }, 503);
    } catch {
      return c.json({ activo: false, error: 'No se pudo contactar al bot. Probá de nuevo en un rato.' }, 502);
    }
  });

  // El cálculo también corre en el servidor, con la misma lógica que el front.
  api.get('/salidas/:token/resultado', async (c) => {
    const g = await repo.obtener(c.req.param('token'));
    if (!g) return c.json({ error: 'No existe' }, 404);
    return c.json({ version: g.version, ...calcular(g.salida) });
  });

  app.route('/api', api);
  app.notFound((c) => c.json({ error: 'No existe' }, 404));
  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: 'Error interno' }, 500);
  });
  return app;
}
