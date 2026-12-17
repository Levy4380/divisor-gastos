import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agregarGasto, extraerToken, interpretar, mencionaAlBot, parsearMonto, quitarMenciones, usuarioDeJid } from '../src/comandos.js';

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
