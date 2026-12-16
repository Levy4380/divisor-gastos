import type { Gasto, Salida } from './tipos';

/**
 * Salida real del 15/12/2026 (Patagonia Puerto Madero), caso de referencia del CLAUDE.md.
 * Fer, Leal y Maza: pinta + refill por cada 2 birras.
 * Palai y Levy (3 c/u): una pinta y un refill propios cada uno, más una pinta y un refill compartidos.
 */
export function salidaEjemplo(): Salida {
  const p = (id: string, nombre: string) => ({ id, nombre });
  const participantes = [p('palai', 'Palai'), p('levy', 'Levy'), p('leal', 'Leal'), p('maza', 'Maza'), p('fer', 'Fer')];

  const grupos: string[][] = [
    ['palai'],
    ['levy'],
    ['palai', 'levy'],
    ['leal'],
    ['leal'],
    ['maza'],
    ['maza'],
    ['fer'],
  ];

  const gastos: Gasto[] = [];
  const refills: string[] = [];
  grupos.forEach((asignados, i) => {
    gastos.push({
      id: `pinta${i + 1}`,
      descripcion: 'Pinta',
      cantidad: 1,
      precioUnitario: 949900,
      asignados,
      ticketId: 't1',
      pagadoPor: null,
    });
    gastos.push({
      id: `refill${i + 1}`,
      descripcion: 'Pinta refill',
      cantidad: 1,
      precioUnitario: 1999500,
      asignados,
      ticketId: 't1',
      pagadoPor: null,
    });
    refills.push(`refill${i + 1}`);
  });
  gastos.push(
    { id: 'papas1', descripcion: 'Papas Patagonia', cantidad: 1, precioUnitario: 1999900, asignados: ['palai', 'levy'], ticketId: 't1', pagadoPor: null },
    { id: 'papas2', descripcion: 'Papas Patagonia', cantidad: 1, precioUnitario: 1999900, asignados: ['fer'], ticketId: 't1', pagadoPor: null },
  );

  return {
    id: 'ejemplo-patagonia',
    nombre: 'Patagonia Puerto Madero',
    fecha: '2026-12-15',
    estado: 'abierta',
    participantes,
    tickets: [{ id: 't1', nombre: 'Mesa 23', total: 14798200 }],
    gastos,
    descuentos: [
      { id: 'd1', descripcion: 'Descuento refill', tipo: 'porcentaje', valor: 80, gastoIds: refills, ticketId: 't1' },
    ],
    pagos: [],
  };
}
