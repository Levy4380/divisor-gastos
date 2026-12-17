import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  agregarGasto,
  agregarPago,
  buscarParaSoy,
  buscarPorNombre,
  extraerToken,
  formatear,
  formatearEstado,
  finalizar,
  formatearParticipantes,
  noSePuedeFinalizar,
  reabrir,
  identificarRemitente,
  interpretar,
  mencionaAlBot,
  parsearMonto,
  quitarMenciones,
  salidaNueva,
  quitarMencionesDe,
  sumarContacto,
  sumarParticipante,
  usuarioDeJid,
} from '../src/comandos.js';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012-_9';

test('parsearMonto usa formato argentino', () => {
  assert.equal(parsearMonto('9.499'), 949900);
  assert.equal(parsearMonto('$9.999,50'), 999950);
  assert.equal(parsearMonto('200'), 20000);
  assert.equal(parsearMonto('birra'), null);
});

test('extraerToken acepta link o token suelto', () => {
  assert.equal(extraerToken(`https://divisor.app/?s=${TOKEN}`), TOKEN);
  assert.equal(extraerToken(TOKEN), TOKEN);
  assert.equal(extraerToken('cualquier cosa'), null);
});

test('desvincular-salida', () => {
  assert.deepEqual(interpretar('Desvincular-salida'), { tipo: 'desvincular' });
});

test('mensajes que no son comandos se ignoran', () => {
  assert.equal(interpretar('che, quién pidió las papas?'), null);
  assert.equal(interpretar(''), null);
  assert.equal(interpretar(null), null);
});

test('cargar-gasto simple, con "pesos" al final', () => {
  assert.deepEqual(interpretar('cargar-gasto birra 200 pesos'), {
    tipo: 'gasto', descripcion: 'birra', cantidad: 1, precioUnitario: 20000, para: null,
  });
});

test('cargar-gasto con cantidad, descripción larga y asignados', () => {
  assert.deepEqual(interpretar('Cargar-gasto 2x Vera IPA pinta $9.499 para Levy, Fer y Palai'), {
    tipo: 'gasto', descripcion: 'Vera IPA pinta', cantidad: 2, precioUnitario: 949900, para: ['Levy', 'Fer', 'Palai'],
  });
});

test('cargar-gasto sin precio y para todos', () => {
  assert.deepEqual(interpretar('cargar-gasto papas para todos'), {
    tipo: 'gasto', descripcion: 'papas', cantidad: 1, precioUnitario: null, para: 'todos',
  });
});

test('cargar-gasto sin descripción es un error', () => {
  assert.equal(interpretar('cargar-gasto').tipo, 'error');
  assert.equal(interpretar('cargar-gasto 200').tipo, 'error');
});

const salida = () => ({
  id: 's', nombre: 'Patagonia', fecha: '2026-12-15', estado: 'abierta',
  participantes: [{ id: 'l', nombre: 'Levy' }, { id: 'f', nombre: 'Fér' }],
  tickets: [], gastos: [], descuentos: [], pagos: [],
});

test('agregarGasto asigna por nombre sin importar tildes ni mayúsculas', () => {
  const r = agregarGasto(salida(), interpretar('cargar-gasto birra 9.499 para levy, fer'));
  assert.equal(r.salida.gastos.length, 1);
  assert.deepEqual(r.gasto.asignados, ['l', 'f']);
  assert.equal(r.gasto.precioUnitario, 949900);
});

test('agregarGasto avisa si un nombre no existe', () => {
  const r = agregarGasto(salida(), interpretar('cargar-gasto birra 9.499 para Maza'));
  assert.match(r.error, /Maza/);
});

test('agregarGasto no toca una salida finalizada', () => {
  const r = agregarGasto({ ...salida(), estado: 'finalizada' }, interpretar('cargar-gasto birra 9.499'));
  assert.match(r.error, /finalizada/);
});

const BOT = new Set(['5491100000000', '987654321']);

test('usuarioDeJid saca dispositivo y dominio', () => {
  assert.equal(usuarioDeJid('5491100000000:12@s.whatsapp.net'), '5491100000000');
  assert.equal(usuarioDeJid('987654321@lid'), '987654321');
});

test('mencionaAlBot reconoce el número o el LID del bot', () => {
  assert.equal(mencionaAlBot(['5491100000000@s.whatsapp.net'], BOT), true);
  assert.equal(mencionaAlBot(['987654321@lid'], BOT), true);
  assert.equal(mencionaAlBot(['111@s.whatsapp.net'], BOT), false);
  assert.equal(mencionaAlBot([], BOT), false);
  assert.equal(mencionaAlBot(undefined, BOT), false);
});

test('quitarMenciones deja el comando listo para interpretar', () => {
  const texto = quitarMenciones('@987654321 cargar-gasto birra 9.499', BOT);
  assert.equal(texto, 'cargar-gasto birra 9.499');
  assert.equal(interpretar(texto).precioUnitario, 949900);
  assert.equal(quitarMenciones('cargar-gasto birra @5491100000000', BOT), 'cargar-gasto birra');
  assert.equal(quitarMenciones('hola @111 y @987654321', BOT), 'hola @111 y');
});

test('formatear en es-AR', () => {
  assert.equal(formatear(3024650), '$30.246,50');
  assert.equal(formatear(0), '$0');
  assert.equal(formatear(-20000), '−$200');
});

test('interpretar los comandos nuevos', () => {
  assert.deepEqual(interpretar('crear-salida Patagonia 17/12'), { tipo: 'crear', nombre: 'Patagonia 17/12' });
  assert.deepEqual(interpretar('crear-salida'), { tipo: 'crear', nombre: null });
  assert.deepEqual(interpretar('sumar-participante'), { tipo: 'sumar', nombre: null });
  assert.deepEqual(interpretar('sumar-participante Juan Pablo'), { tipo: 'sumar', nombre: 'Juan Pablo' });
  assert.deepEqual(interpretar('soy Levy'), { tipo: 'soy', nombre: 'Levy' });
  assert.equal(interpretar('soy').tipo, 'error');
  assert.deepEqual(interpretar('Estado'), { tipo: 'estado' });
  assert.equal(interpretar('estado de la cuenta?'), null);
  assert.deepEqual(interpretar('cargar-pago 200 de levy'), { tipo: 'pago', monto: 20000, de: 'levy' });
  assert.deepEqual(interpretar('cargar-pago $20.000,50'), { tipo: 'pago', monto: 2000050, de: null });
  assert.equal(interpretar('cargar-pago de levy').tipo, 'error');
  assert.equal(interpretar('cargar-pago 0').tipo, 'error');
});

test('salidaNueva usa la fecha de Argentina y un nombre por defecto', () => {
  // 17/12 a las 23:30 en Buenos Aires ya es 18/12 en UTC.
  const s = salidaNueva(null, new Date('2026-12-18T02:30:00Z'));
  assert.equal(s.fecha, '2026-12-17');
  assert.equal(s.nombre, 'Salida 17/12');
  assert.equal(salidaNueva('Patagonia').nombre, 'Patagonia');
});

test('identificarRemitente: primero el vínculo, después el nombre de WhatsApp', () => {
  const s = salida();
  assert.equal(identificarRemitente(s, ['f'], 'Levy').id, 'f');
  assert.equal(identificarRemitente(s, ['borrado'], 'levy').id, 'l');
  assert.equal(identificarRemitente(s, [], 'Fer').id, 'f');
  assert.equal(identificarRemitente(s, [], 'Tomás'), null);
  assert.equal(identificarRemitente(s, [], null), null);
});

test('sumarParticipante sin nombre usa el de WhatsApp y no duplica', () => {
  const r = sumarParticipante(salida(), { nombre: null }, 'Maza');
  assert.equal(r.participante.nombre, 'Maza');
  assert.equal(r.esElRemitente, true);
  assert.equal(r.salida.participantes.length, 3);

  const ya = sumarParticipante(salida(), { nombre: null }, 'levy');
  assert.equal(ya.yaExistia, true);
  assert.equal(ya.salida, undefined);

  assert.match(sumarParticipante(salida(), { nombre: 'LEVY' }, 'Otro').error, /ya está/);
  assert.match(sumarParticipante(salida(), { nombre: null }, null).error, /nombre/);
});

test('buscarParaSoy', () => {
  assert.equal(buscarParaSoy(salida(), { nombre: 'fer' }).participante.id, 'f');
  assert.match(buscarParaSoy(salida(), { nombre: 'Maza' }).error, /Maza/);
});

test('gasto sin "para" va a quien lo manda, y si no se sabe quién es se rechaza', () => {
  const cmd = interpretar('cargar-gasto birra 200 pesos');
  assert.deepEqual(agregarGasto(salida(), cmd, { id: 'l', nombre: 'Levy' }).gasto.asignados, ['l']);
  assert.match(agregarGasto(salida(), cmd, null).error, /`\/sp`/);
  assert.deepEqual(agregarGasto(salida(), interpretar('cargar-gasto papas para todos')).gasto.asignados, ['l', 'f']);
});

test('agregarPago: "de" o quien lo manda', () => {
  const s = salida();
  const r = agregarPago(s, interpretar('cargar-pago 200 de fer'), null);
  assert.deepEqual(r.pago, { id: r.pago.id, participanteId: 'f', monto: 20000, ticketId: null, nota: '' });
  assert.equal(agregarPago(s, interpretar('cargar-pago 200'), { id: 'l', nombre: 'Levy' }).pago.participanteId, 'l');
  assert.match(agregarPago(s, interpretar('cargar-pago 200'), null).error, /No sé quién sos/);
  assert.match(agregarPago(s, interpretar('cargar-pago 200 de Maza'), null).error, /Maza/);
});

test('formatearEstado', () => {
  const s = salida();
  const texto = formatearEstado(
    s,
    {
      totalConsumido: 3000000,
      totalPagado: 1000000,
      lineas: [
        { participanteId: 'l', nombre: 'Levy', consumido: 1000000, pagado: 1000000, saldo: 0 },
        { participanteId: 'f', nombre: 'Fér', consumido: 2000000, pagado: 0, saldo: -2000000 },
      ],
      transferencias: [],
      validacion: { errores: ['"papas" no tiene precio.'], advertencias: [] },
    },
    'https://app/?s=x',
  );
  assert.match(texto, /\*Patagonia\*/);
  assert.match(texto, /Levy\*: consumió \$10\.000, pagó \$10\.000 → está justo/);
  assert.match(texto, /Fér\*: consumió \$20\.000, pagó \$0 → pone \$20\.000/);
  assert.match(texto, /no tiene precio/);
  assert.ok(texto.endsWith('https://app/?s=x'));
});

test('buscarPorNombre: exacto o por palabra si no hay ambigüedad', () => {
  const s = { ...salida(), participantes: [{ id: 'a', nombre: 'Tomás Levy' }, { id: 'b', nombre: 'Juan Levy' }, { id: 'c', nombre: 'Fer Maza' }] };
  assert.equal(buscarPorNombre(s, 'tomas levy').id, 'a');
  assert.equal(buscarPorNombre(s, 'maza').id, 'c');
  assert.equal(buscarPorNombre(s, 'levy'), undefined); // dos Levy
  assert.equal(buscarPorNombre(s, 'lev'), undefined);
});

test('atajos', () => {
  assert.deepEqual(interpretar('/cp 200 de levy'), { tipo: 'pago', monto: 20000, de: 'levy' });
  assert.deepEqual(interpretar('/cs Patagonia'), { tipo: 'crear', nombre: 'Patagonia' });
  assert.deepEqual(interpretar('/STATUS'), { tipo: 'estado' });
  assert.equal(interpretar('/cg birra 9.499').precioUnitario, 949900);
  assert.deepEqual(interpretar('/sp'), { tipo: 'sumar', nombre: null });
  assert.deepEqual(interpretar('/vs ' + TOKEN), { tipo: 'vincular', token: TOKEN });
  assert.deepEqual(interpretar('/ds'), { tipo: 'desvincular' });
  assert.deepEqual(interpretar('/ayuda'), { tipo: 'ayuda' });
  assert.deepEqual(interpretar('/p'), { tipo: 'participantes' });
  assert.deepEqual(interpretar('Participantes'), { tipo: 'participantes' });
  assert.equal(interpretar('participantes de la juntada'), null);
  assert.equal(interpretar('/otro'), null);
});

test('la ayuda menciona todos los atajos', async () => {
  const { AYUDA, ATAJOS } = await import('../src/comandos.js');
  for (const atajo of Object.keys(ATAJOS)) assert.ok(AYUDA.includes(atajo), atajo);
});

test('formatearParticipantes arroba a los vinculados, con el tipo de id del chat', () => {
  const s = { ...salida(), participantes: [...salida().participantes, { id: 'm', nombre: 'Maza' }] };
  const vinculos = [
    { usuario: '111@lid', participanteId: 'l' },
    { usuario: '5491111@s.whatsapp.net', participanteId: 'l' },
    { usuario: '5492222@s.whatsapp.net', participanteId: 'f' },
  ];
  const { texto, menciones } = formatearParticipantes(s, vinculos, 'lid');
  assert.deepEqual(menciones, ['111@lid', '5492222@s.whatsapp.net']);
  assert.match(texto, /Participantes de Patagonia\* \(3\)/);
  assert.match(texto, /• Levy: @111\n/);
  assert.match(texto, /• Fér: @5492222/);
  assert.match(texto, /Maza _\(sin WhatsApp vinculado\)_/);
  assert.match(texto, /soy <nombre>/);

  const otra = formatearParticipantes(s, vinculos, 's.whatsapp.net');
  assert.deepEqual(otra.menciones, ['5491111@s.whatsapp.net', '5492222@s.whatsapp.net']);
  assert.match(formatearParticipantes({ ...s, participantes: [] }, [], 'lid').texto, /no tiene participantes/);
});

test('los mensajes del bot usan los atajos, nunca el comando largo', async () => {
  const { readFile } = await import('node:fs/promises');
  const { AYUDA, ATAJOS } = await import('../src/comandos.js');
  const largos = Object.values(ATAJOS);
  for (const largo of largos) assert.ok(!AYUDA.includes('`' + largo), `la ayuda menciona ${largo}`);
  // Textos entre comillas/backticks del código que se mandan por WhatsApp: ningún comando largo dentro de `...`.
  for (const archivo of ['../src/comandos.js', '../src/worker.js']) {
    const codigo = (await readFile(new URL(archivo, import.meta.url), 'utf8'))
      .split('\n')
      .filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)) // sin comentarios
      .join('\n');
    for (const largo of largos) {
      assert.ok(!codigo.includes('`' + largo), `${archivo} le muestra \`${largo}\` al usuario`);
      assert.ok(!codigo.includes('\\`' + largo), `${archivo} le muestra \\\`${largo}\` al usuario`);
    }
  }
  const r = agregarGasto(salida(), interpretar('/cg birra 1'), null);
  assert.match(r.error, /`\/sp`/);
});

test('finalizar y reabrir', () => {
  assert.deepEqual(interpretar('/fin'), { tipo: 'finalizar' });
  assert.deepEqual(interpretar('/reabrir'), { tipo: 'reabrir' });
  assert.equal(finalizar(salida()).salida.estado, 'finalizada');
  assert.match(finalizar({ ...salida(), estado: 'finalizada' }).error, /ya está finalizada/);
  assert.equal(reabrir({ ...salida(), estado: 'finalizada' }).salida.estado, 'abierta');
  assert.match(reabrir(salida()).error, /ya está abierta/);
  const t = noSePuedeFinalizar(['"papas" no tiene precio.'], 'https://app/?s=x');
  assert.match(t, /• "papas" no tiene precio\./);
  assert.match(t, /`\/fin`: https:\/\/app\/\?s=x$/);
});

test('sumarContacto: nuevo, existente o renombra al que quedó con el número', () => {
  const nuevo = sumarContacto(salida(), 'Paleari', '5491122');
  assert.equal(nuevo.accion, 'nuevo');
  assert.equal(nuevo.salida.participantes.at(-1).nombre, 'Paleari');

  const ya = sumarContacto(salida(), 'levy', '5491122');
  assert.equal(ya.accion, 'existente');
  assert.equal(ya.participante.id, 'l');
  assert.equal(ya.salida, undefined);

  const conNumero = { ...salida(), participantes: [...salida().participantes, { id: 'n', nombre: '@5491122' }] };
  const ren = sumarContacto(conNumero, 'Paleari', '5491122');
  assert.equal(ren.accion, 'renombrado');
  assert.equal(ren.participante.id, 'n');
  assert.deepEqual(ren.salida.participantes.map((p) => p.nombre), ['Levy', 'Fér', 'Paleari']);

  assert.match(sumarContacto(salida(), '', '1').error, /`\/sp @persona Nombre`/);
  assert.match(sumarContacto(salida(), '@5491122', '1').error, /cómo se llama/);
});

test('quitarMencionesDe', () => {
  assert.equal(quitarMencionesDe('@5491122 Paleari', ['5491122']), 'Paleari');
  assert.equal(quitarMencionesDe('@5491122', ['5491122']), '');
  assert.equal(quitarMencionesDe(null, ['1']), '');
});
