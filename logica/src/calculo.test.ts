import { describe, expect, it } from 'vitest';
import { calcular, detallePersona, montoDescuento, validar } from './calculo';
import { formatear, parsear, repartir } from './dinero';
import { salidaEjemplo } from './ejemplo';

const porNombre = (salida = salidaEjemplo()) =>
  Object.fromEntries(calcular(salida).lineas.map((l) => [l.nombre, l]));

describe('dinero', () => {
  it('reparte sin perder centavos, el resto en orden', () => {
    expect(repartir(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(repartir(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(repartir(1999900, [1, 1])).toEqual([999950, 999950]);
  });

  it('formatea en es-AR', () => {
    expect(formatear(3024650)).toBe('$30.246,50');
    expect(formatear(2699600)).toBe('$26.996');
    expect(formatear(-12796800)).toBe('−$127.968');
  });

  it('parsea como escribe un argentino', () => {
    expect(parsear('9.499')).toBe(949900);
    expect(parsear('$ 19.995,00')).toBe(1999500);
    expect(parsear('9999,5')).toBe(999950);
    expect(parsear('')).toBeNull();
    expect(parsear('abc')).toBeNull();
  });
});

describe('caso de referencia: Patagonia 15/12', () => {
  it('el descuento del 80% en refills da 127.968', () => {
    const s = salidaEjemplo();
    expect(montoDescuento(s.descuentos[0], s)).toBe(-12796800);
  });

  it('el total consumido da exacto 147.982', () => {
    expect(calcular(salidaEjemplo()).totalConsumido).toBe(14798200);
  });

  it('cada uno consume lo esperado', () => {
    const r = porNombre();
    expect(r.Palai.consumido).toBe(3024650);
    expect(r.Levy.consumido).toBe(3024650);
    expect(r.Leal.consumido).toBe(2699600);
    expect(r.Maza.consumido).toBe(2699600);
    expect(r.Fer.consumido).toBe(3349700);
  });

  it('el ticket cierra contra sus gastos (sin advertencia de ticket)', () => {
    const v = validar(salidaEjemplo());
    expect(v.errores).toEqual([]);
    expect(v.advertencias.some((a) => a.includes('ticket'))).toBe(false);
  });

  it('si Levy pagó todo, los demás le transfieren a él', () => {
    const s = salidaEjemplo();
    s.pagos.push({ id: 'p1', participanteId: 'levy', monto: 14798200, ticketId: 't1', nota: '' });
    const r = calcular(s);
    expect(r.validacion.advertencias).toEqual([]);
    expect(r.transferencias.every((t) => t.para === 'levy')).toBe(true);
    expect(r.transferencias.reduce((a, t) => a + t.monto, 0)).toBe(14798200 - 3024650);
  });

  it('el descuento no le toca a quien no tomó refill', () => {
    const s = salidaEjemplo();
    s.participantes.push({ id: 'abstemio', nombre: 'Abstemio' });
    s.gastos.push({ id: 'agua', descripcion: 'Agua', cantidad: 1, precioUnitario: 300000, asignados: ['abstemio'], ticketId: null, pagadoPor: null });
    expect(porNombre(s).Abstemio.consumido).toBe(300000);
  });
});

describe('validaciones', () => {
  it('no se puede finalizar con gastos sin precio', () => {
    const s = salidaEjemplo();
    s.gastos[0].precioUnitario = null;
    expect(validar(s).errores).toContain('"Pinta" no tiene precio.');
  });

  it('un gasto "ya pagado" genera el pago automático', () => {
    const s = salidaEjemplo();
    s.gastos.push({ id: 'x', descripcion: 'Fernet', cantidad: 1, precioUnitario: 500000, asignados: ['maza'], ticketId: null, pagadoPor: 'maza' });
    const r = porNombre(s);
    expect(r.Maza.pagado).toBe(500000);
  });
});

describe('detalle por persona', () => {
  it('el total de cada persona coincide con calcular()', () => {
    const s = salidaEjemplo();
    const r = calcular(s);
    for (const l of r.lineas) expect(detallePersona(s, l.participanteId).total).toBe(l.consumido);
  });

  it('Palai: gastos propios, compartidos con Levy y su parte del descuento', () => {
    const d = detallePersona(salidaEjemplo(), 'palai');
    expect(d.conPrecio).toHaveLength(5); // 2 propios + 2 compartidos + papas
    expect(d.conPrecio.filter((x) => x.compartidoCon.includes('levy'))).toHaveLength(3);
    expect(d.descuentos).toHaveLength(1);
    expect(d.total).toBe(3024650);
  });

  it('los gastos sin precio van aparte y no suman', () => {
    const s = salidaEjemplo();
    s.gastos.find((g) => g.id === 'papas1')!.precioUnitario = null;
    const d = detallePersona(s, 'palai');
    expect(d.sinPrecio.map((x) => x.gasto.id)).toEqual(['papas1']);
    expect(d.total).toBe(3024650 - 999950);
  });
});
