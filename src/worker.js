/**
 * Bot de WhatsApp del divisor de gastos.
 * Se conecta como dispositivo vinculado (Baileys), escucha los comandos en los chats
 * y carga los gastos en la API. Confirma con una reacción: ✅ salió bien, ❌ falló.
 *
 * Variables de entorno:
 *   DATABASE_URL  mysql://… (la misma base que la API; Laravel Cloud la inyecta)
 *   API_URL       URL de la app del divisor, ej. https://divisor-gastos.laravel.cloud
 *   WA_NUMERO     número del bot, solo dígitos con código de país (ej. 5491122334455).
 *                 Hace falta para la primera vinculación: el código sale en los logs.
 *   PORT          puerto del health check (/up). Laravel Cloud lo define solo.
 *   LOG_LEVEL     opcional; con `debug` se loguea cada mensaje que llega (sin el texto).
 */
import { createServer } from 'node:http';
import makeWASocket, { Browsers, DisconnectReason, normalizeMessageContent } from 'baileys';
import pino from 'pino';
import { ErrorApi, modificarSalida, obtenerSalida } from './api.js';
import { useMySQLAuthState } from './auth-mysql.js';
import { AYUDA, agregarGasto, interpretar, mencionaAlBot, quitarMenciones, usuarioDeJid } from './comandos.js';
import { desvincularChat, prepararTablas, tokenDelChat, vincularChat } from './db.js';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const NUMERO = (process.env.WA_NUMERO ?? '').replace(/\D/g, '');

if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL');
if (!process.env.API_URL) throw new Error('Falta API_URL');

let estado = 'iniciando';
let sock;

// Health check para Laravel Cloud. Siempre 200: mientras espera la vinculación también está "sano".
createServer((req, res) => {
  if (req.url === '/up') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ whatsapp: estado }));
  } else {
    res.writeHead(404).end();
  }
}).listen(Number(process.env.PORT ?? 8080));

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
      logger.info('Conectado a WhatsApp');
    }

    if (connection === 'close') {
      estado = 'desconectado';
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
      logger.info({ codigo }, 'Conexión cerrada, reconectando en 3 s');
      setTimeout(conectar, 3000);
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
    for (const msg of messages) encolar(() => procesar(msg));
  });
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

const reaccionar = (msg, emoji) => sock.sendMessage(msg.key.remoteJid, { react: { text: emoji, key: msg.key } });
const responder = (msg, texto) => sock.sendMessage(msg.key.remoteJid, { text: texto }, { quoted: msg });

async function procesar(msg) {
  if (msg.key.fromMe) return;
  const chat = msg.key.remoteJid;
  const esGrupo = chat.endsWith('@g.us');
  const ids = idsDelBot();
  // En los grupos solo se atiende si arroban al bot; en privado, siempre.
  if (esGrupo && !mencionaAlBot(mencionadosEn(msg), ids)) return;
  const cmd = interpretar(quitarMenciones(textoDe(msg), ids));
  if (!cmd) return;
  logger.info({ comando: cmd.tipo, grupo: esGrupo }, 'Comando recibido');

  const fallar = async (texto) => {
    await reaccionar(msg, '❌');
    await responder(msg, texto);
  };

  try {
    if (cmd.tipo === 'ayuda') return await responder(msg, AYUDA);
    if (cmd.tipo === 'error') return await fallar(cmd.mensaje);

    if (cmd.tipo === 'vincular') {
      if (!cmd.token) return await fallar('Pasame el link de la salida (el de "Compartir"). Ejemplo: `vincular-salida https://…?s=…`');
      const { salida } = await obtenerSalida(cmd.token);
      await vincularChat(chat, cmd.token);
      await reaccionar(msg, '✅');
      return await responder(msg, `Listo, este chat carga gastos en *${salida.nombre}*.`);
    }

    if (cmd.tipo === 'desvincular') {
      if (!(await desvincularChat(chat))) return await fallar('Este chat no tenía ninguna salida vinculada.');
      await reaccionar(msg, '✅');
      return await responder(msg, 'Listo, este chat ya no carga gastos en ninguna salida. La salida sigue existiendo en la app.');
    }

    if (cmd.tipo === 'gasto') {
      const token = await tokenDelChat(chat);
      if (!token) return await fallar('Este chat no tiene una salida vinculada. Usá `vincular-salida <link>` primero (en grupos, arrobándome).');
      const r = await modificarSalida(token, (salida) => agregarGasto(salida, cmd));
      if (r.error) return await fallar(r.error);
      await reaccionar(msg, '✅');
      logger.info({ chat: chat.slice(-12) }, 'Gasto cargado');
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
