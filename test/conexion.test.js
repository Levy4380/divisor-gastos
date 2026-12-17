import assert from 'node:assert/strict';
import { test } from 'node:test';
import { esEnVivo, seCongelo, timestampMs } from '../src/conexion.js';

test('seCongelo', () => {
  assert.equal(seCongelo(0, 5_000), false);
  assert.equal(seCongelo(0, 15_000), false);
  assert.equal(seCongelo(0, 15_001), true);
  assert.equal(seCongelo(0, 3_600_000), true);
});

test('timestampMs acepta número, string o Long', () => {
  assert.equal(timestampMs(1_797_520_000), 1_797_520_000_000);
  assert.equal(timestampMs('10'), 10_000);
  assert.equal(timestampMs({ toNumber: () => 10 }), 10_000);
  assert.equal(timestampMs(undefined), 0);
});

test('esEnVivo: solo lo mandado con el bot conectado', () => {
  const conectado = 1_000_000;
  const ahora = conectado + 60_000;
  assert.equal(esEnVivo(conectado + 30_000, conectado, ahora), true);
  assert.equal(esEnVivo(conectado - 3_000, conectado, ahora), true); // margen de reloj
  assert.equal(esEnVivo(conectado - 60_000, conectado, ahora), false); // se mandó mientras dormía
  assert.equal(esEnVivo(ahora - 180_000, ahora - 300_000, ahora), false); // muy viejo
  assert.equal(esEnVivo(0, conectado, ahora), false);
  assert.equal(esEnVivo(conectado, 0, ahora), false); // todavía no conectó
});
