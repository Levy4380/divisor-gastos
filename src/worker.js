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
 *   PORT          puerto del health check (/up). Laravel Cloud lo define solo.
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
  const chat = msg.key.remoteJid;
  const esGrupo = chat.endsWith('@g.us');
  const ids = idsDelBot();
  // En los grupos solo se atiende si arroban al bot; en privado, siempre.
  if (esGrupo && !mencionaAlBot(mencionadosEn(msg), ids)) return;
  const cmd = interpretar(quitarMenciones(textoDe(msg), ids));
  if (!cmd) return;
  logger.info({ comando: cmd.tipo, grupo: esGrupo }, 'Comando recibido');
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
