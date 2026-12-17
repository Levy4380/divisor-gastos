/**
 * Interpretación de los mensajes de WhatsApp y cambios sobre la salida.
 * Es lógica pura (sin red ni base), así que se puede testear sola: ver test/comandos.test.js.
 *
 * Comandos:
 *   crear-salida [nombre]
 *   vincular-salida <link o token>
 *   desvincular-salida
 *   sumar-participante [nombre]        sin nombre: suma a quien lo manda, con su nombre de WhatsApp
 *   soy <nombre>                       dice qué participante es quien lo manda
 *   cargar-gasto [2x] <descripción> [precio] [para Nombre, Nombre | para todos]
 *   cargar-pago <monto> [de <nombre>]
 *   estado
 *   finalizar-salida                   la cierra y muestra quién le pasa cuánto a quién
 *   reabrir-salida
 *   participantes                      lista y arroba a los que tienen WhatsApp vinculado
 *   divisor-ayuda
 * Cada uno tiene una versión corta: ver ATAJOS.
 */
import { randomUUID } from 'node:crypto';

export const AYUDA = [
  '*Divisor de gastos*',
  '',
  'En los grupos, arrobame: `@Divisor /status`. En privado no hace falta.',
  '',
  '*Salida*',
  '• `/cs Patagonia`: crea una salida nueva y la conecta a este chat.',
  '• `/vs <link>`: conecta este chat con una salida que ya existe.',
  '• `/ds`: desconecta este chat (la salida no se borra).',
  '• `/status`: cuánto va cada uno y el link de la salida.',
  '• `/fin`: finaliza la salida y muestra quién le pasa cuánto a quién.',
  '• `/reabrir`: la vuelve a abrir para seguir cargando.',
  '',
  '*Gente*',
  '• `/p`: la lista de participantes, arrobando a cada uno.',
  '• `/sp`: te suma con tu nombre de WhatsApp.',
  '• `/sp Fer`: suma a otra persona.',
  '• `/sp @Fer Fer`: suma a otra persona arrobándola, así después la puedo arrobar.',
  '• `soy Levy`: si ya estabas cargado con otro nombre, te reconozco como Levy.',
  '',
  '*Gastos y pagos*',
  '• `/cg birra 9.499`: un gasto tuyo. El precio es por unidad y es opcional.',
  '• `/cg 2x pinta 9.499 para Levy, Fer`: con cantidad y para otros.',
  '• `/cg papas 19.999 para todos`',
  '• `/cp 20.000`: un pago tuyo. `/cp 20.000 de Levy`: de otro.',
  '',
  '`/ayuda`: este mensaje.',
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

/** Igual que formatear() de @divisor/logica: 3024650 → "$30.246,50". */
export function formatear(centavos) {
  const abs = Math.abs(centavos);
  const enteros = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dec = abs % 100;
  return `${centavos < 0 ? '−' : ''}$${dec ? `${enteros},${dec.toString().padStart(2, '0')}` : enteros}`;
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
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const mismoNombre = (salida, nombre) => salida.participantes.find((p) => normalizar(p.nombre) === normalizar(nombre));

/**
 * Busca un participante por nombre: primero exacto (sin tildes ni mayúsculas) y, si no hay,
 * por palabra suelta siempre que haya uno solo ("levy" → "Tomás Levy").
 */
export function buscarPorNombre(salida, nombre) {
  const exacto = mismoNombre(salida, nombre);
  if (exacto) return exacto;
  const buscado = normalizar(nombre);
  const candidatos = salida.participantes.filter((p) => normalizar(p.nombre).split(/\s+/).includes(buscado));
  return candidatos.length === 1 ? candidatos[0] : undefined;
}

const listaDeNombres = (salida) => salida.participantes.map((p) => p.nombre).join(', ') || 'nadie todavía';

const error = (mensaje) => ({ tipo: 'error', mensaje });

/** Versiones cortas de los comandos. */
export const ATAJOS = {
  '/cs': 'crear-salida',
  '/vs': 'vincular-salida',
  '/ds': 'desvincular-salida',
  '/status': 'estado',
  '/sp': 'sumar-participante',
  '/cg': 'cargar-gasto',
  '/cp': 'cargar-pago',
  '/ayuda': 'divisor-ayuda',
  '/p': 'participantes',
  '/fin': 'finalizar-salida',
  '/reabrir': 'reabrir-salida',
};

/**
 * Convierte un texto en un comando, o null si el mensaje no es para el bot.
 * `para: null` en un gasto y `de: null` en un pago quieren decir "de quien lo manda".
 */
export function interpretar(texto) {
  const t = (texto ?? '').trim();
  const [primera = '', ...resto] = t.split(/\s+/);
  const comando = ATAJOS[normalizar(primera)] ?? normalizar(primera);
  const argumentos = resto.join(' ').trim();

  switch (comando) {
    case 'divisor-ayuda':
      return { tipo: 'ayuda' };
    case 'estado':
      // "estado" solo, para no reaccionar a frases que empiezan con esa palabra.
      return argumentos ? null : { tipo: 'estado' };
    case 'participantes':
      return argumentos ? null : { tipo: 'participantes' };
    case 'finalizar-salida':
      return { tipo: 'finalizar' };
    case 'reabrir-salida':
      return { tipo: 'reabrir' };
    case 'desvincular-salida':
      return { tipo: 'desvincular' };
    case 'vincular-salida':
      return { tipo: 'vincular', token: extraerToken(argumentos) };
    case 'crear-salida':
      if (argumentos.length > 120) return error('El nombre es muy largo (máximo 120 caracteres).');
      return { tipo: 'crear', nombre: argumentos || null };
    case 'sumar-participante':
      if (argumentos.length > 60) return error('El nombre es muy largo (máximo 60 caracteres).');
      return { tipo: 'sumar', nombre: argumentos || null };
    case 'soy':
      if (!argumentos) return error('Decime con qué nombre estás en la salida. Ejemplo: `soy Levy`');
      return { tipo: 'soy', nombre: argumentos };
    case 'cargar-pago':
      return interpretarPago(argumentos);
    case 'cargar-gasto':
      return interpretarGasto(argumentos);
    default:
      return null;
  }
}

function interpretarPago(argumentos) {
  const m = argumentos.match(/^(\S+)(?:\s+de\s+(.+))?$/i);
  const monto = m ? parsearMonto(m[1]) : null;
  if (!monto) return error('Falta el monto. Ejemplo: `/cp 20.000` o `/cp 20.000 de Levy`');
  return { tipo: 'pago', monto, de: m[2]?.trim() || null };
}

function interpretarGasto(argumentos) {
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
  if (!descripcion || /^[\d.,$]+$/.test(descripcion))
    return error('Falta qué es el gasto. Ejemplo: `/cg birra 9.499`');
  if (descripcion.length > 120) return error('La descripción es muy larga (máximo 120 caracteres).');
  if (cantidad < 1 || cantidad > 10_000) return error('La cantidad tiene que estar entre 1 y 10.000.');

  return { tipo: 'gasto', descripcion, cantidad, precioUnitario, para };
}

/** Fecha de hoy (YYYY-MM-DD) en Argentina. */
export function hoy(ahora = new Date()) {
  return ahora.toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
}

export function salidaNueva(nombre, ahora = new Date()) {
  const fecha = hoy(ahora);
  const [, mes, dia] = fecha.split('-');
  return {
    id: randomUUID(),
    nombre: nombre || `Salida ${dia}/${mes}`,
    fecha,
    estado: 'abierta',
    participantes: [],
    tickets: [],
    gastos: [],
    descuentos: [],
    pagos: [],
  };
}

/**
 * Quién mandó el mensaje, dentro de la salida.
 * 1) el participante que esa persona ya tiene vinculado (por `soy` o `sumar-participante`);
 * 2) si no, el participante que se llama igual que su nombre de WhatsApp.
 * @returns {{ id: string, nombre: string } | null}
 */
export function identificarRemitente(salida, idsVinculados, nombreWhatsapp) {
  for (const id of idsVinculados ?? []) {
    const p = salida.participantes.find((x) => x.id === id);
    if (p) return p;
  }
  return nombreWhatsapp ? (buscarPorNombre(salida, nombreWhatsapp) ?? null) : null;
}

const noTeConozco = (salida) =>
  `No sé quién sos en esta salida. Sumate con \`/sp\` o, si ya estás con otro nombre, mandá \`soy <nombre>\`. En la salida están: ${listaDeNombres(salida)}.`;

const finalizada = { error: 'La salida está finalizada. Mandá `/reabrir` para cambiarla.' };

/**
 * Suma un participante. Sin nombre, usa el de WhatsApp de quien lo manda y lo vincula con esa persona
 * (si ya existía alguien con ese nombre, solo lo vincula).
 * @returns {{ salida?, participante, yaExistia: boolean, esElRemitente: boolean } | { error }}
 */
export function sumarParticipante(salida, cmd, nombreWhatsapp) {
  if (salida.estado === 'finalizada') return finalizada;
  const esElRemitente = !cmd.nombre;
  const nombre = (cmd.nombre ?? nombreWhatsapp ?? '').trim().slice(0, 60);
  if (!nombre) return { error: 'No pude ver tu nombre de WhatsApp. Mandá `/sp <nombre>`.' };

  const existente = mismoNombre(salida, nombre);
  if (existente) {
    if (esElRemitente) return { participante: existente, yaExistia: true, esElRemitente };
    return { error: `${existente.nombre} ya está en la salida.` };
  }
  const participante = { id: randomUUID(), nombre };
  return {
    salida: { ...salida, participantes: [...salida.participantes, participante] },
    participante,
    yaExistia: false,
    esElRemitente,
  };
}

/**
 * `/sp @contacto [nombre]`: suma a otra persona arrobándola, y la deja vinculada a ese contacto.
 * - Si ya hay un participante con ese nombre, solo se vincula (no se duplica).
 * - Si quedó un participante con el número como nombre ("@5491122…", de antes), se le cambia el nombre.
 * - Si no, se agrega.
 * @param usuario parte de usuario del JID arrobado ("5491122…"), para encontrar el participante con el número como nombre.
 * @returns {{ salida?, participante, accion: 'nuevo' | 'existente' | 'renombrado' } | { error }}
 */
export function sumarContacto(salida, nombre, usuario) {
  if (salida.estado === 'finalizada') return finalizada;
  const limpio = (nombre ?? '').trim().slice(0, 60);
  if (!limpio || limpio.startsWith('@')) return { error: 'No sé cómo se llama. Mandá `/sp @persona Nombre`.' };

  const existente = mismoNombre(salida, limpio);
  if (existente) return { participante: existente, accion: 'existente' };

  const conNumero = salida.participantes.find((p) => p.nombre.trim() === `@${usuario}`);
  if (conNumero) {
    const participante = { ...conNumero, nombre: limpio };
    return {
      salida: { ...salida, participantes: salida.participantes.map((p) => (p.id === conNumero.id ? participante : p)) },
      participante,
      accion: 'renombrado',
    };
  }

  const participante = { id: randomUUID(), nombre: limpio };
  return { salida: { ...salida, participantes: [...salida.participantes, participante] }, participante, accion: 'nuevo' };
}

/** Saca del texto las menciones ("@5491122…") a estos usuarios. */
export function quitarMencionesDe(texto, usuarios) {
  const set = new Set(usuarios);
  return (texto ?? '')
    .replace(/@(\d+)/g, (todo, num) => (set.has(num) ? '' : todo))
    .replace(/\s+/g, ' ')
    .trim();
}

/** `soy <nombre>`: busca el participante para vincularlo con quien lo manda. */
export function buscarParaSoy(salida, cmd) {
  const p = buscarPorNombre(salida, cmd.nombre);
  if (!p) return { error: `No hay nadie llamado ${cmd.nombre}. En la salida están: ${listaDeNombres(salida)}.` };
  return { participante: p };
}

/**
 * Agrega un gasto. Sin "para", queda asignado a quien lo manda (`remitente`), y si no se sabe quién es, se rechaza.
 * @returns {{ salida, gasto } | { error }}
 */
export function agregarGasto(salida, cmd, remitente = null) {
  if (salida.estado === 'finalizada') return finalizada;

  let asignados = [];
  if (cmd.para === 'todos') {
    asignados = salida.participantes.map((p) => p.id);
    if (!asignados.length) return { error: 'La salida no tiene participantes todavía.' };
  } else if (Array.isArray(cmd.para)) {
    const faltan = [];
    for (const nombre of cmd.para) {
      const p = buscarPorNombre(salida, nombre);
      if (!p) faltan.push(nombre);
      else if (!asignados.includes(p.id)) asignados.push(p.id);
    }
    if (faltan.length) return { error: `No encontré a: ${faltan.join(', ')}. En la salida están: ${listaDeNombres(salida)}.` };
  } else {
    if (!remitente) return { error: noTeConozco(salida) };
    asignados = [remitente.id];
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

/**
 * Agrega un pago. Sin "de", es de quien lo manda.
 * @returns {{ salida, pago, participante } | { error }}
 */
export function agregarPago(salida, cmd, remitente = null) {
  if (salida.estado === 'finalizada') return finalizada;
  let participante = remitente;
  if (cmd.de) {
    participante = buscarPorNombre(salida, cmd.de);
    if (!participante) return { error: `No encontré a ${cmd.de}. En la salida están: ${listaDeNombres(salida)}.` };
  } else if (!participante) {
    return { error: noTeConozco(salida) };
  }
  const pago = { id: randomUUID(), participanteId: participante.id, monto: cmd.monto, ticketId: null, nota: '' };
  return { salida: { ...salida, pagos: [...salida.pagos, pago] }, pago, participante };
}

/**
 * Resumen para `estado`, con el resultado de GET /api/salidas/:token/resultado.
 */
export function formatearEstado(salida, resultado, link) {
  const r = [];
  r.push(`*${salida.nombre}*${salida.estado === 'finalizada' ? ' (finalizada)' : ''}`);

  if (!resultado.lineas.length) {
    r.push('', 'Todavía no hay participantes. Sumate con `/sp`.');
  } else {
    r.push(`Consumido: ${formatear(resultado.totalConsumido)} · Pagado: ${formatear(resultado.totalPagado)}`, '');
    for (const l of resultado.lineas) {
      const saldo =
        l.saldo < 0 ? `pone ${formatear(-l.saldo)}` : l.saldo > 0 ? `le devuelven ${formatear(l.saldo)}` : 'está justo';
      r.push(`• *${l.nombre}*: consumió ${formatear(l.consumido)}, pagó ${formatear(l.pagado)} → ${saldo}`);
    }
  }

  if (salida.estado === 'finalizada' && resultado.transferencias.length) {
    const nombre = (id) => salida.participantes.find((p) => p.id === id)?.nombre ?? '?';
    r.push('', '*Transferencias*');
    for (const t of resultado.transferencias) r.push(`• ${nombre(t.de)} le pasa ${formatear(t.monto)} a ${nombre(t.para)}`);
  }

  const avisos = [...resultado.validacion.errores, ...resultado.validacion.advertencias];
  if (avisos.length) {
    r.push('', '*Pendiente*');
    for (const a of avisos.slice(0, 6)) r.push(`• ${a}`);
    if (avisos.length > 6) r.push(`• y ${avisos.length - 6} más`);
  }

  r.push('', link);
  return r.join('\n');
}

/**
 * Lista de participantes para `participantes`. Arroba a los que tienen WhatsApp vinculado.
 * `vinculos`: [{ usuario: JID, participanteId }], del más nuevo al más viejo.
 * `dominio`: "lid" o "s.whatsapp.net", el tipo de id preferido para arrobar en este chat.
 * @returns {{ texto: string, menciones: string[] }}
 */
export function formatearParticipantes(salida, vinculos, dominio) {
  if (!salida.participantes.length) {
    return { texto: `*${salida.nombre}* no tiene participantes todavía. Sumate con \`/sp\`.`, menciones: [] };
  }
  const menciones = [];
  const lineas = salida.participantes.map((p) => {
    const suyos = vinculos.filter((v) => v.participanteId === p.id).map((v) => v.usuario);
    const jid = suyos.find((j) => j.endsWith(`@${dominio}`)) ?? suyos[0];
    if (!jid) return `• ${p.nombre} _(sin WhatsApp vinculado)_`;
    if (!menciones.includes(jid)) menciones.push(jid);
    return `• ${p.nombre}: @${jid.split('@')[0]}`;
  });
  const texto = [`*Participantes de ${salida.nombre}* (${salida.participantes.length})`, '', ...lineas];
  if (lineas.some((l) => l.includes('sin WhatsApp vinculado'))) {
    texto.push('', 'Los que no están vinculados pueden mandar `/sp` (si no están) o `soy <nombre>`.');
  }
  return { texto: texto.join('\n'), menciones };
}

/**
 * Pasa la salida a finalizada. Las validaciones (sin precio, sin asignar) las hace el servidor:
 * antes de llamar a esto, el worker revisa `resultado.validacion.errores`.
 */
export function finalizar(salida) {
  if (salida.estado === 'finalizada') return { error: 'La salida ya está finalizada. Mandá `/status` para ver las transferencias.' };
  return { salida: { ...salida, estado: 'finalizada' } };
}

export function reabrir(salida) {
  if (salida.estado === 'abierta') return { error: 'La salida ya está abierta.' };
  return { salida: { ...salida, estado: 'abierta' } };
}

/** Por qué no se puede finalizar todavía, para responder en el chat. */
export function noSePuedeFinalizar(errores, link) {
  const r = ['No se puede finalizar todavía:', ...errores.slice(0, 8).map((e) => `• ${e}`)];
  if (errores.length > 8) r.push(`• y ${errores.length - 8} más`);
  r.push('', `Completalo desde la app y volvé a mandar \`/fin\`: ${link}`);
  return r.join('\n');
}
