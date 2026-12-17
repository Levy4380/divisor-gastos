/**
 * Interpretación de los mensajes de WhatsApp. Es lógica pura (sin red ni base),
 * así que se puede testear sola: ver test/comandos.test.js.
 *
 * Comandos:
 *   vincular-salida <link o token>
 *   desvincular-salida
 *   cargar-gasto [2x] <descripción> [precio] [para Nombre, Nombre | para todos]
 *   divisor-ayuda
 */
import { randomUUID } from 'node:crypto';

export const AYUDA = [
  '*Divisor de gastos*',
  '',
  'En los grupos, arrobame al principio: `@Divisor cargar-gasto birra 9.499`. En privado no hace falta.',
  '',
  '• `vincular-salida <link>`: conecta este chat con una salida (el link de "Compartir").',
  '• `desvincular-salida`: desconecta este chat de su salida (la salida no se borra).',
  '• `cargar-gasto birra 9.499`: agrega un gasto. El precio es por unidad y es opcional.',
  '• `cargar-gasto 2x pinta 9.499 para Levy, Fer`: con cantidad y asignados.',
  '• `cargar-gasto papas 19.999 para todos`: asignado a todos.',
  '',
  'Si sale bien, reacciono con ✅. Si algo falla, con ❌ y te explico por qué.',
].join('\n');

/** Igual que parsear() de @divisor/logica: el punto es miles, la coma es decimal. Devuelve centavos o null. */
export function parsearMonto(texto) {
  const limpio = texto.replace(/[$\s]/g, '').replace(/\./g, '');
  if (limpio === '') return null;
  if (!/^\d+(,\d{0,2})?$/.test(limpio)) return null;
  const [enteros, dec = ''] = limpio.split(',');
  return parseInt(enteros, 10) * 100 + parseInt(dec.padEnd(2, '0') || '0', 10);
}

/** Saca el token de un link `...?s=TOKEN` o de un token suelto (32 caracteres base64url). */
export function extraerToken(texto) {
  const enLink = texto.match(/[?&]s=([A-Za-z0-9_-]{32})(?![A-Za-z0-9_-])/);
  if (enLink) return enLink[1];
  const suelto = texto.trim().match(/^[A-Za-z0-9_-]{32}$/);
  return suelto ? suelto[0] : null;
}

/** Parte de usuario de un JID: "5491122:3@s.whatsapp.net" → "5491122", "1234@lid" → "1234". */
export const usuarioDeJid = (jid) => (jid ?? '').split('@')[0].split(':')[0];

/** true si alguno de los JIDs mencionados es el bot (por número o por LID). */
export function mencionaAlBot(mencionados, idsBot) {
  return (mencionados ?? []).some((jid) => idsBot.has(usuarioDeJid(jid)));
}

/** Saca del texto las menciones al bot ("@5491122…"), para poder interpretar el comando. */
export function quitarMenciones(texto, idsBot) {
  return (texto ?? '')
    .replace(/@(\d+)/g, (todo, num) => (idsBot.has(num) ? '' : todo))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Minúsculas y sin tildes, para comparar nombres. */
export const normalizar = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Convierte un texto en un comando, o null si el mensaje no es para el bot.
 * @returns {null | {tipo:'ayuda'} | {tipo:'desvincular'} | {tipo:'vincular', token:string|null} |
 *   {tipo:'gasto', descripcion:string, cantidad:number, precioUnitario:number|null, para:string[]|'todos'|null} |
 *   {tipo:'error', mensaje:string}}
 */
export function interpretar(texto) {
  const t = (texto ?? '').trim();
  const [primera = '', ...resto] = t.split(/\s+/);
  const comando = normalizar(primera);
  const argumentos = resto.join(' ');

  if (comando === 'divisor-ayuda') return { tipo: 'ayuda' };
  if (comando === 'desvincular-salida') return { tipo: 'desvincular' };
  if (comando === 'vincular-salida') return { tipo: 'vincular', token: extraerToken(argumentos) };
  if (comando !== 'cargar-gasto') return null;

  // "para ..." (la última aparición) separa los asignados.
  let cuerpo = argumentos;
  let para = null;
  const m = cuerpo.match(/^(.*?)\s+para\s+(.+)$/i) ?? cuerpo.match(/^()para\s+(.+)$/i);
  if (m) {
    cuerpo = m[1];
    const nombres = m[2]
      .split(/\s*,\s*|\s+y\s+/i)
      .map((n) => n.trim())
      .filter(Boolean);
    para = nombres.length === 1 && normalizar(nombres[0]) === 'todos' ? 'todos' : nombres;
  }

  const tokens = cuerpo.split(/\s+/).filter(Boolean);

  // Cantidad opcional al principio: "2x", "x2" o "2".
  let cantidad = 1;
  const cant = tokens[0]?.match(/^(?:(\d+)x|x(\d+))$/i) ?? (tokens.length > 1 ? tokens[0].match(/^(\d+)()$/) : null);
  if (cant) {
    cantidad = parseInt(cant[1] || cant[2], 10);
    tokens.shift();
  }

  // Precio opcional al final; se ignoran "pesos" o "$" sueltos.
  while (tokens.length && /^(pesos?|\$)$/i.test(tokens.at(-1))) tokens.pop();
  let precioUnitario = null;
  if (tokens.length > 1) {
    const monto = parsearMonto(tokens.at(-1));
    if (monto !== null) {
      precioUnitario = monto;
      tokens.pop();
    }
  }

  const descripcion = tokens.join(' ');
  if (!descripcion || /^[\d.,$]+$/.test(descripcion)) return { tipo: 'error', mensaje: 'Falta qué es el gasto. Ejemplo: `cargar-gasto birra 9.499`' };
  if (descripcion.length > 120) return { tipo: 'error', mensaje: 'La descripción es muy larga (máximo 120 caracteres).' };
  if (cantidad < 1 || cantidad > 10_000) return { tipo: 'error', mensaje: 'La cantidad tiene que estar entre 1 y 10.000.' };

  return { tipo: 'gasto', descripcion, cantidad, precioUnitario, para };
}

/**
 * Agrega el gasto a la salida. No modifica la original.
 * @returns {{ salida: object, gasto: object } | { error: string }}
 */
export function agregarGasto(salida, cmd) {
  if (salida.estado === 'finalizada') {
    return { error: 'La salida está finalizada. Reabrila desde la app para cargar más gastos.' };
  }

  let asignados = [];
  if (cmd.para === 'todos') {
    asignados = salida.participantes.map((p) => p.id);
  } else if (Array.isArray(cmd.para)) {
    const faltan = [];
    for (const nombre of cmd.para) {
      const p = salida.participantes.find((x) => normalizar(x.nombre) === normalizar(nombre));
      if (p) {
        if (!asignados.includes(p.id)) asignados.push(p.id);
      } else {
        faltan.push(nombre);
      }
    }
    if (faltan.length) {
      const hay = salida.participantes.map((p) => p.nombre).join(', ') || 'nadie todavía';
      return { error: `No encontré a: ${faltan.join(', ')}. En la salida están: ${hay}.` };
    }
  }

  const gasto = {
    id: randomUUID(),
    descripcion: cmd.descripcion,
    cantidad: cmd.cantidad,
    precioUnitario: cmd.precioUnitario,
    asignados,
    ticketId: null,
    pagadoPor: null,
  };
  return { salida: { ...salida, gastos: [...salida.gastos, gasto] }, gasto };
}
