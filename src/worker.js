/**
 * Bot de WhatsApp del divisor de gastos.
 * Se conecta como dispositivo vinculado (Baileys), escucha los comandos en los chats
 * y carga salidas, participantes, gastos y pagos en la API. Confirma con una reacción: ✅ salió bien, ❌ falló.
 *
 * Variables de entorno:
 *   DATABASE_URL  mysql://… (la misma base que la API; Laravel Cloud la inyecta)
 *   API_URL       URL de la app del divisor, ej. https://divisor-gastos.laravel.cloud
 *   WA_NUMERO     número del bot, solo dígitos con código de país (ej. 5491122334455).
 *                 Hace falta para la primera vinculación: el código sale en los logs.
 *   PORT          puerto de /up y /despertar. Laravel Cloud lo define solo.
 *   URL_PUBLICA   opcional: la URL del worker. Si está, mientras lo usan se hace un request a sí
 *                 mismo cada 5 minutos para que Laravel Cloud no lo hiberne en el medio.
 *   LOG_LEVEL     opcional; con `debug` se loguea cada mensaje que llega (sin el texto).
 *   DEMORA_MIN_SEG / DEMORA_MAX_SEG  opcionales (1 y 4): "escribiendo…" antes de atender un comando.
 *   LIMITE_TEXTOS_POR_CHAT    opcional (6): mensajes de texto por minuto en cada chat.
 *   LIMITE_ENVIOS_POR_MINUTO  opcional (30): envíos por minuto en total (textos y reacciones).
 *   BORRAR_DESPUES_SEG  opcional (60 por defecto): en los grupos, los mensajes del bot se borran
 *                 solos después de ese tiempo. 0 = no se borran.
 */
import { createServer } from 'node:http';
import makeWASocket, { Browsers, DisconnectReason, jidNormalizedUser, normalizeMessageContent } from 'baileys';
import pino from 'pino';
import { crearSalida, ErrorApi, linkDeSalida, modificarSalida, obtenerResultado, obtenerSalida } from './api.js';
import { useMySQLAuthState } from './auth-mysql.js';
import { esEnVivo, seCongelo, timestampMs } from './conexion.js';
import { crearLimitador, demoraAlAzar } from './limite.js';
import {
  AYUDA,
  agregarGasto,
  agregarPago,
  buscarParaSoy,
  formatearEstado,
  finalizar,
  formatearParticipantes,
  noSePuedeFinalizar,
  quitarMencionesDe,
  reabrir,
  identificarRemitente,
  interpretar,
  mencionaAlBot,
  quitarMenciones,
  salidaNueva,
  sumarContacto,
  sumarParticipante,
  usuarioDeJid,
} from './comandos.js';
import {
  desvincularChat,
  participantesDe,
  vinculosDeSalida,
  prepararTablas,
  tokenDelChat,
  vincularChat,
  vincularParticipante,
} from './db.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const NUMERO = (process.env.WA_NUMERO ?? '').replace(/\D/g, '');

if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL');
if (!process.env.API_URL) throw new Error('Falta API_URL');

let estado = 'iniciando';
let sock;
let conectadoDesde = 0; // cuándo se abrió la conexión actual (para ignorar mensajes viejos)
let reconectando = false;
let esperandoConexion = []; // resolvers de /despertar

/**
 * Laravel Cloud hiberna el entorno y lo despierta con un request HTTP, restaurando el proceso
 * tal como estaba. La conexión con WhatsApp no sobrevive: hay que rehacerla.
 * El "latido" detecta ese congelamiento (el reloj salta) y fuerza la reconexión.
 */
let ultimoLatido = Date.now();
setInterval(() => {
  if (seCongelo(ultimoLatido)) {
    logger.info('El proceso estuvo congelado (hibernación): reconecto');
    forzarReconexion();
  }
  ultimoLatido = Date.now();
}, 5_000).unref();

function forzarReconexion() {
  // Sin sock todavía no arrancó; sin registrar, está esperando el código de vinculación.
  if (reconectando || !sock || !auth.state.creds.registered) return;
  reconectando = true;
  estado = 'reconectando';
  conectadoDesde = 0;
  sock.end(undefined); // dispara connection.update 'close' → conectar()
}

/** Espera a que la conexión esté abierta, como mucho `ms`. */
function esperarConexion(ms) {
  if (estado === 'conectado') return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    esperandoConexion.push(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

const json = (res, codigo, datos) => {
  res.writeHead(codigo, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(datos));
};

createServer(async (req, res) => {
  const ruta = (req.url ?? '').split('?')[0];

  // Health check para Laravel Cloud. Siempre 200: mientras espera la vinculación también está "sano".
  if (ruta === '/up') return json(res, 200, { whatsapp: estado });

  // Lo llama la app del divisor (botón "Activar bot"). El request en sí despierta el entorno;
  // acá se asegura que la conexión con WhatsApp esté viva y se responde cuando lo está.
  if (ruta === '/despertar') {
    if (seCongelo(ultimoLatido)) {
      ultimoLatido = Date.now();
      forzarReconexion();
    }
    if (estado === 'esperando-vinculacion') {
      return json(res, 503, { activo: false, whatsapp: estado, mensaje: 'Falta vincular el número del bot (el código está en los logs).' });
    }
    const conectado = await esperarConexion(25_000);
    if (conectado) return json(res, 200, { activo: true, whatsapp: estado, mensaje: 'Bot activo' });
    return json(res, 503, { activo: false, whatsapp: estado, mensaje: 'El bot no se pudo conectar a WhatsApp. Probá de nuevo en un rato.' });
  }

  res.writeHead(404).end();
}).listen(Number(process.env.PORT ?? 8080));

/**
 * Mientras lo usan, el bot se hace un request a sí mismo (como mucho cada 5 minutos), así
 * Laravel Cloud cuenta actividad y no lo hiberna en el medio de una salida.
 */
const URL_PUBLICA = (process.env.URL_PUBLICA ?? '').replace(/\/+$/, '');
let ultimoAutoPing = 0;
function mantenerDespierto() {
  if (!URL_PUBLICA || Date.now() - ultimoAutoPing < 5 * 60_000) return;
  ultimoAutoPing = Date.now();
  fetch(`${URL_PUBLICA}/up`, { signal: AbortSignal.timeout(10_000) }).catch((e) =>
    logger.warn({ err: e }, 'No se pudo hacer el auto-ping'),
  );
}

await prepararTablas();
const auth = await useMySQLAuthState();

function conectar() {
  let pidioCodigo = false;

  sock = makeWASocket({
    auth: auth.state,
    logger: logger.child({ modulo: 'baileys' }, { level: 'warn' }),
    browser: Browsers.ubuntu('Divisor de gastos'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', auth.guardarCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    // Primera vez: en vez de escanear un QR, se pide un código para "Vincular con número de teléfono".
    if (qr && !auth.state.creds.registered && !pidioCodigo) {
      pidioCodigo = true;
      estado = 'esperando-vinculacion';
      if (!NUMERO) {
        logger.error('Falta WA_NUMERO para pedir el código de vinculación.');
        return;
      }
      try {
        const codigo = await sock.requestPairingCode(NUMERO);
        logger.info(`CÓDIGO DE VINCULACIÓN: ${codigo.match(/.{1,4}/g).join('-')}`);
        logger.info('En el celular del bot: WhatsApp → Dispositivos vinculados → Vincular con número de teléfono.');
      } catch (e) {
        logger.error({ err: e }, 'No se pudo pedir el código de vinculación');
      }
    }

    if (connection === 'open') {
      estado = 'conectado';
      conectadoDesde = Date.now();
      reconectando = false;
      logger.info('Conectado a WhatsApp');
      for (const avisar of esperandoConexion.splice(0)) avisar();
    }

    if (connection === 'close') {
      estado = reconectando ? 'reconectando' : 'desconectado';
      conectadoDesde = 0;
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut) {
        // Desvincularon el dispositivo desde el celular: se borra la sesión y se sale.
        // Laravel Cloud reinicia el proceso y pide un código nuevo.
        logger.warn('Sesión cerrada desde el celular. Borro la sesión para volver a vincular.');
        await auth.borrarSesion();
        process.exit(1);
      }
      if (codigo === DisconnectReason.connectionReplaced) {
        logger.error('Otra instancia se conectó con la misma sesión. ¿Hay más de un proceso corriendo?');
      }
      // Si la cerramos a propósito, se reconecta en el acto; si se cayó sola (o falla de nuevo), a los 3 s.
      const espera = reconectando ? 0 : 3000;
      reconectando = false;
      logger.info({ codigo, espera }, 'Conexión cerrada, reconectando');
      setTimeout(conectar, espera);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    for (const msg of messages) {
      logger.debug(
        {
          type,
          fromMe: msg.key.fromMe,
          grupo: msg.key.remoteJid?.endsWith('@g.us'),
          texto: textoDe(msg) !== null,
          mencionaAlBot: mencionaAlBot(mencionadosEn(msg), idsDelBot()),
          stub: msg.messageStubType,
        },
        'Mensaje recibido',
      );
      // Sin contenido = WhatsApp todavía no le pasó al bot las claves para descifrarlo
      // (pasa con los primeros mensajes de un grupo después de vincular).
      if (!msg.message && msg.messageStubType) logger.warn('Llegó un mensaje que no se pudo descifrar todavía');
    }
    if (type !== 'notify') return;
    for (const msg of messages) {
      recordarContacto(msg);
      encolar(() => procesar(msg));
    }
  });
}

/**
 * Nombre de WhatsApp de la gente que escribe en los chats, para `/sp @persona` sin nombre.
 * Solo en memoria (se pierde al reiniciar) y solo el nombre visible, nunca el texto.
 */
const contactos = new Map(); // JID → { nombre, jids }
function recordarContacto(msg) {
  if (msg.key.fromMe || !msg.pushName) return;
  const jids = usuariosDe(msg);
  for (const jid of jids) contactos.set(jid, { nombre: msg.pushName.trim(), jids });
  if (contactos.size > 5000) contactos.delete(contactos.keys().next().value);
}

// Los mensajes se procesan de a uno, así dos gastos seguidos no compiten entre sí.
let cola = Promise.resolve();
const encolar = (tarea) => {
  cola = cola.then(tarea).catch((e) => logger.error({ err: e }, 'Error procesando un mensaje'));
};

function textoDe(msg) {
  const m = normalizeMessageContent(msg.message);
  return m?.conversation ?? m?.extendedTextMessage?.text ?? null;
}

function mencionadosEn(msg) {
  return normalizeMessageContent(msg.message)?.extendedTextMessage?.contextInfo?.mentionedJid ?? [];
}

/** El bot puede aparecer mencionado por su número o por su LID. */
function idsDelBot() {
  return new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map(usuarioDeJid));
}

/**
 * Para no parecer un bot ante WhatsApp:
 * - antes de atender un comando, "escribiendo…" durante 1 a 4 segundos al azar;
 * - como mucho LIMITE_TEXTOS_POR_CHAT mensajes de texto por minuto en cada chat (si se pasa, reacciona con ⏳);
 * - como mucho LIMITE_ENVIOS_POR_MINUTO envíos por minuto en total (textos y reacciones; si se pasa, no manda nada).
 * Los cambios en la salida se guardan igual: el límite es solo sobre lo que el bot manda.
 */
const DEMORA_MIN_MS = Number(process.env.DEMORA_MIN_SEG ?? 1) * 1000;
const DEMORA_MAX_MS = Number(process.env.DEMORA_MAX_SEG ?? 4) * 1000;
const textosPorChat = crearLimitador({ maximo: Number(process.env.LIMITE_TEXTOS_POR_CHAT ?? 6) });
const enviosTotales = crearLimitador({ maximo: Number(process.env.LIMITE_ENVIOS_POR_MINUTO ?? 30) });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function pareceHumano(chat) {
  const ms = demoraAlAzar(DEMORA_MIN_MS, DEMORA_MAX_MS);
  if (ms <= 0) return;
  await sock.sendPresenceUpdate('composing', chat).catch(() => {});
  await esperar(ms);
  await sock.sendPresenceUpdate('paused', chat).catch(() => {});
}

async function reaccionar(msg, emoji) {
  if (!enviosTotales.permitir()) return logger.warn('Límite global de envíos: no reacciono');
  return sock.sendMessage(msg.key.remoteJid, { react: { text: emoji, key: msg.key } });
}
/**
 * En los grupos, los mensajes de texto del bot se borran solos después de BORRAR_DESPUES_SEG
 * (por defecto 60; 0 = no borrar). Las reacciones quedan. Los timers viven en memoria:
 * si el proceso se reinicia antes, ese mensaje no se borra.
 */
const BORRAR_DESPUES_MS = Number(process.env.BORRAR_DESPUES_SEG ?? 60) * 1000;

async function enviar(msg, contenido) {
  const chat = msg.key.remoteJid;
  if (!textosPorChat.permitir(chat)) {
    logger.warn('Límite de mensajes en este chat: reacciono con ⏳ en vez de responder');
    return reaccionar(msg, '⏳');
  }
  if (!enviosTotales.permitir()) return logger.warn('Límite global de envíos: no respondo');
  const enviado = await sock.sendMessage(chat, contenido, { quoted: msg });
  if (BORRAR_DESPUES_MS > 0 && chat.endsWith('@g.us') && enviado?.key) {
    setTimeout(() => {
      sock.sendMessage(chat, { delete: enviado.key }).catch((e) => logger.warn({ err: e }, 'No se pudo borrar un mensaje'));
    }, BORRAR_DESPUES_MS).unref();
  }
  return enviado;
}

const responder = (msg, texto) => enviar(msg, { text: texto });

/**
 * JIDs con los que WhatsApp identifica a quien manda el mensaje (número y/o LID), sin el dispositivo.
 * Se guardan completos (con dominio) para poder arrobar a la persona después.
 */
function usuariosDe(msg) {
  const k = msg.key;
  const jids = k.remoteJid?.endsWith('@g.us') ? [k.participant, k.participantAlt] : [k.remoteJid, k.remoteJidAlt];
  return [...new Set(jids.filter(Boolean).map(jidNormalizedUser))];
}

const SIN_SALIDA =
  'Este chat no tiene una salida. Creá una con `/cs <nombre>` o conectá una existente con `/vs <link>`.';

async function procesar(msg) {
  if (msg.key.fromMe) return;
  // Solo mensajes en vivo: lo que se mandó mientras el bot dormía no se procesa.
  if (!esEnVivo(timestampMs(msg.messageTimestamp), conectadoDesde)) return;
  const chat = msg.key.remoteJid;
  const esGrupo = chat.endsWith('@g.us');
  const ids = idsDelBot();
  // En los grupos solo se atiende si arroban al bot; en privado, siempre.
  if (esGrupo && !mencionaAlBot(mencionadosEn(msg), ids)) return;
  const cmd = interpretar(quitarMenciones(textoDe(msg), ids));
  if (!cmd) return;
  logger.info({ comando: cmd.tipo, grupo: esGrupo }, 'Comando recibido');
  mantenerDespierto();
  await pareceHumano(chat);

  const nombreWhatsapp = msg.pushName?.trim() || null;
  const usuarios = usuariosDe(msg);

  const ok = () => reaccionar(msg, '✅');
  const fallar = async (texto) => {
    await reaccionar(msg, '❌');
    await responder(msg, texto);
  };

  try {
    switch (cmd.tipo) {
      case 'ayuda':
        return await responder(msg, AYUDA);

      case 'error':
        return await fallar(cmd.mensaje);

      case 'crear': {
        const { token, salida } = await crearSalida(salidaNueva(cmd.nombre));
        await vincularChat(chat, token); // reemplaza la que hubiera
        await ok();
        return await responder(
          msg,
          `Creé *${salida.nombre}* y la conecté a este chat.\nSumense con \`/sp\`.\n\n${linkDeSalida(token)}`,
        );
      }

      case 'vincular': {
        if (!cmd.token) return await fallar('Pasame el link de la salida (el de "Compartir"). Ejemplo: `/vs https://…?s=…`');
        const { salida } = await obtenerSalida(cmd.token);
        await vincularChat(chat, cmd.token);
        await ok();
        return await responder(msg, `Listo, este chat carga gastos en *${salida.nombre}*.`);
      }

      case 'desvincular':
        if (!(await desvincularChat(chat))) return await fallar('Este chat no tenía ninguna salida vinculada.');
        await ok();
        return await responder(msg, 'Listo, este chat ya no carga gastos en ninguna salida. La salida sigue existiendo en la app.');
    }

    // El resto de los comandos trabaja sobre la salida vinculada al chat.
    const token = await tokenDelChat(chat);
    if (!token) return await fallar(SIN_SALIDA);

    switch (cmd.tipo) {
      case 'estado': {
        const [{ salida }, resultado] = await Promise.all([obtenerSalida(token), obtenerResultado(token)]);
        return await responder(msg, formatearEstado(salida, resultado, linkDeSalida(token)));
      }

      case 'finalizar': {
        const previo = await obtenerResultado(token);
        if (previo.validacion.errores.length) return await fallar(noSePuedeFinalizar(previo.validacion.errores, linkDeSalida(token)));
        const r = await modificarSalida(token, finalizar);
        if (r.error) return await fallar(r.error);
        await ok();
        const resultado = await obtenerResultado(token);
        return await responder(msg, formatearEstado(r.salida, resultado, linkDeSalida(token)));
      }

      case 'reabrir': {
        const r = await modificarSalida(token, reabrir);
        if (r.error) return await fallar(r.error);
        await ok();
        return await responder(msg, `*${r.salida.nombre}* está abierta de nuevo. Cuando terminen, \`/fin\`.`);
      }

      case 'participantes': {
        const [{ salida }, vinculos] = await Promise.all([obtenerSalida(token), vinculosDeSalida(token)]);
        // Se arroba con el mismo tipo de id (número o LID) con el que escribe la gente en este chat.
        const dominio = (msg.key.participant ?? msg.key.remoteJid).split('@')[1];
        const { texto, menciones } = formatearParticipantes(salida, vinculos, dominio);
        return await enviar(msg, { text: texto, mentions: menciones });
      }

      case 'sumar': {
        // `/sp @persona [nombre]`: suma a otra persona y la vincula a ese contacto.
        const arrobados = [...new Set(mencionadosEn(msg).map(jidNormalizedUser))].filter(
          (jid) => !ids.has(usuarioDeJid(jid)),
        );
        if (arrobados.length > 1) return await fallar('Sumá de a una persona: `/sp @persona Nombre`.');
        if (arrobados.length === 1) {
          const jid = arrobados[0];
          const usuario = usuarioDeJid(jid);
          const conocido = contactos.get(jid);
          const nombre = quitarMencionesDe(cmd.nombre, [usuario]) || conocido?.nombre || null;
          const r = await modificarSalida(token, (salida) => sumarContacto(salida, nombre, usuario));
          if (r.error) return await fallar(r.error);
          await vincularParticipante(token, conocido?.jids ?? [jid], r.participante.id);
          await ok();
          const que = { nuevo: 'sumé a', existente: 'ya estaba', renombrado: 'le puse nombre a' }[r.accion];
          return await enviar(msg, { text: `Listo, ${que} @${usuario} como *${r.participante.nombre}*.`, mentions: [jid] });
        }

        const r = await modificarSalida(token, (salida) => sumarParticipante(salida, cmd, nombreWhatsapp));
        if (r.error) return await fallar(r.error);
        if (r.esElRemitente) await vincularParticipante(token, usuarios, r.participante.id);
        await ok();
        if (r.yaExistia) return await responder(msg, `Ya estabas como *${r.participante.nombre}*. Listo, ahora te reconozco.`);
        return;
      }

      case 'soy': {
        const { salida } = await obtenerSalida(token);
        const r = buscarParaSoy(salida, cmd);
        if (r.error) return await fallar(r.error);
        await vincularParticipante(token, usuarios, r.participante.id);
        await ok();
        return await responder(msg, `Listo, sos *${r.participante.nombre}*. Lo que cargues sin nombre va a tu cuenta.`);
      }

      case 'gasto':
      case 'pago': {
        const vinculados = await participantesDe(token, usuarios);
        const agregar = cmd.tipo === 'gasto' ? agregarGasto : agregarPago;
        let remitente = null;
        const r = await modificarSalida(token, (salida) => {
          remitente = identificarRemitente(salida, vinculados, nombreWhatsapp);
          return agregar(salida, cmd, remitente);
        });
        if (r.error) return await fallar(r.error);
        // Si se lo reconoció por el nombre de WhatsApp, se guarda para la próxima.
        if (remitente && !vinculados.includes(remitente.id)) await vincularParticipante(token, usuarios, remitente.id);
        await ok();
        logger.info({ comando: cmd.tipo }, 'Cargado');
        return;
      }
    }
  } catch (e) {
    if (e instanceof ErrorApi) return await fallar(e.message);
    logger.error({ err: e }, 'Error inesperado');
    await fallar('Algo falló de mi lado. Probá de nuevo en un rato.');
  }
}

process.on('SIGTERM', () => {
  logger.info('SIGTERM: cerrando');
  sock?.end(undefined);
  process.exit(0);
});

conectar();
