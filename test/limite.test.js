import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearLimitador, demoraAlAzar } from '../src/limite.js';

test('crearLimitador deja pasar hasta el máximo por minuto y por clave', () => {
  let t = 0;
  const l = crearLimitador({ maximo: 2, ventanaMs: 60_000, ahora: () => t });
  assert.equal(l.permitir('a'), true);
  assert.equal(l.permitir('a'), true);
  assert.equal(l.permitir('a'), false);
  assert.equal(l.permitir('b'), true); // otra clave, otro cupo
  t = 59_999;
  assert.equal(l.permitir('a'), false);
  t = 60_000; // ya pasó un minuto del primero y del segundo
  assert.equal(l.permitir('a'), true);
  assert.equal(l.permitir('a'), true);
  assert.equal(l.permitir('a'), false);
});

test('los rechazos no ocupan cupo', () => {
  let t = 0;
  const l = crearLimitador({ maximo: 1, ventanaMs: 1000, ahora: () => t });
  assert.equal(l.permitir(), true);
  t = 500;
  assert.equal(l.permitir(), false);
  t = 1000;
  assert.equal(l.permitir(), true);
});

test('demoraAlAzar queda entre el mínimo y el máximo', () => {
  assert.equal(demoraAlAzar(1000, 4000, () => 0), 1000);
  assert.equal(demoraAlAzar(1000, 4000, () => 0.999999), 4000);
  assert.equal(demoraAlAzar(1000, 4000, () => 0.5), 2500);
});
