import { formatear, repartir } from './dinero';
import type { Centavos, Descuento, Gasto, Salida } from './tipos';

export function totalGasto(g: Gasto): Centavos | null {
  return g.precioUnitario === null ? null : g.precioUnitario * g.cantidad;
}

/** Monto (negativo) de un descuento. null si alguno de sus gastos no tiene precio. */
export function montoDescuento(d: Descuento, salida: Salida): Centavos | null {
  if (d.tipo === 'monto') return -Math.abs(d.valor);
  let base = 0;
  for (const id of d.gastoIds) {
    const g = salida.gastos.find((x) => x.id === id);
    if (!g) continue;
    const t = totalGasto(g);
    if (t === null) return null;
    base += t;
  }
  return -Math.round((base * d.valor) / 100);
}

/** Parte de un gasto que le corresponde a cada participante (en el orden de la salida). */
function partesDeGasto(g: Gasto, salida: Salida): Map<string, Centavos> {
  const res = new Map<string, Centavos>();
  const total = totalGasto(g);
  if (total === null) return res;
  const ordenados = salida.participantes.filter((p) => g.asignados.includes(p.id));
  if (ordenados.length === 0) return res;
  const partes = repartir(total, ordenados.map(() => 1));
  ordenados.forEach((p, i) => res.set(p.id, partes[i]));
  return res;
}

export interface Validacion {
  errores: string[];
  advertencias: string[];
}

export interface Linea {
  participanteId: string;
  nombre: string;
  consumido: Centavos;
  pagado: Centavos;
  /** pagado − consumido. Positivo: le devuelven. Negativo: tiene que poner. */
  saldo: Centavos;
}

export interface Transferencia {
  de: string;
  para: string;
  monto: Centavos;
}

export interface Resultado {
  totalConsumido: Centavos;
  totalPagado: Centavos;
  lineas: Linea[];
  transferencias: Transferencia[];
  validacion: Validacion;
}

export function validar(salida: Salida): Validacion {
  const errores: string[] = [];
  const advertencias: string[] = [];

  if (salida.participantes.length === 0) errores.push('No hay participantes.');

  for (const g of salida.gastos) {
    if (g.precioUnitario === null) errores.push(`"${g.descripcion}" no tiene precio.`);
    if (g.asignados.length === 0) errores.push(`"${g.descripcion}" no está asignado a nadie.`);
  }
  for (const d of salida.descuentos) {
    if (d.gastoIds.length === 0) errores.push(`El descuento "${d.descripcion}" no se aplica a ningún gasto.`);
    if (d.tipo === 'porcentaje' && (d.valor <= 0 || d.valor > 100))
      errores.push(`El descuento "${d.descripcion}" tiene un porcentaje inválido.`);
  }

  if (errores.length === 0) {
    const consumido = totalConsumido(salida);
    const pagado = totalPagado(salida);
    if (pagado < consumido)
      advertencias.push(`Faltan ${formatear(consumido - pagado)} en pagos para cubrir lo consumido.`);
    if (pagado > consumido)
      advertencias.push(`Los pagos superan lo consumido por ${formatear(pagado - consumido)}.`);

    for (const t of salida.tickets) {
      if (t.total === null) continue;
      const suma = sumaTicket(salida, t.id);
      if (suma !== t.total)
        advertencias.push(
          `El ticket "${t.nombre}" dice ${formatear(t.total)} pero sus gastos suman ${formatear(suma)}.`,
        );
    }
  }
  return { errores, advertencias };
}

export function sumaTicket(salida: Salida, ticketId: string): Centavos {
  let suma = 0;
  for (const g of salida.gastos) if (g.ticketId === ticketId) suma += totalGasto(g) ?? 0;
  for (const d of salida.descuentos) if (d.ticketId === ticketId) suma += montoDescuento(d, salida) ?? 0;
  return suma;
}

function totalConsumido(salida: Salida): Centavos {
  let t = 0;
  for (const g of salida.gastos) t += totalGasto(g) ?? 0;
  for (const d of salida.descuentos) t += montoDescuento(d, salida) ?? 0;
  return t;
}

/** Pagos cargados + pagos automáticos de gastos marcados como "ya pagado". */
export function pagosEfectivos(salida: Salida): { participanteId: string; monto: Centavos }[] {
  const res = salida.pagos.map((p) => ({ participanteId: p.participanteId, monto: p.monto }));
  for (const g of salida.gastos) {
    const t = totalGasto(g);
    if (g.pagadoPor && t !== null) res.push({ participanteId: g.pagadoPor, monto: t });
  }
  return res;
}

function totalPagado(salida: Salida): Centavos {
  return pagosEfectivos(salida).reduce((a, p) => a + p.monto, 0);
}

/**
 * Cuánto le toca a cada participante de cada gasto y de cada descuento.
 * Los gastos sin precio y los descuentos que dependen de ellos no aparecen.
 */
export function repartos(salida: Salida): {
  porGasto: Map<string, Map<string, Centavos>>;
  porDescuento: Map<string, Map<string, Centavos>>;
} {
  const porGasto = new Map<string, Map<string, Centavos>>();
  for (const g of salida.gastos) porGasto.set(g.id, partesDeGasto(g, salida));

  // Descuentos: proporcional a lo que cada uno consumió de los gastos elegidos
  const porDescuento = new Map<string, Map<string, Centavos>>();
  for (const d of salida.descuentos) {
    const monto = montoDescuento(d, salida);
    if (monto === null || d.gastoIds.length === 0) continue;
    const pesos = salida.participantes.map((p) =>
      d.gastoIds.reduce((a, gid) => a + (porGasto.get(gid)?.get(p.id) ?? 0), 0),
    );
    if (pesos.every((x) => x <= 0)) continue;
    const partes = repartir(monto, pesos);
    const m = new Map<string, Centavos>();
    salida.participantes.forEach((p, i) => {
      if (partes[i] !== 0) m.set(p.id, partes[i]);
    });
    porDescuento.set(d.id, m);
  }
  return { porGasto, porDescuento };
}

export interface DetallePersona {
  /** Gastos con precio en los que participa, con su parte. */
  conPrecio: { gasto: Gasto; parte: Centavos; compartidoCon: string[] }[];
  /** Gastos sin precio en los que participa. */
  sinPrecio: { gasto: Gasto; compartidoCon: string[] }[];
  /** Su parte de cada descuento (negativa). */
  descuentos: { descuento: Descuento; parte: Centavos }[];
  /** Lo que lleva consumido sin contar los gastos sin precio. */
  total: Centavos;
}

export function detallePersona(salida: Salida, participanteId: string): DetallePersona {
  const { porGasto, porDescuento } = repartos(salida);
  const otros = (g: Gasto) => g.asignados.filter((id) => id !== participanteId);
  const conPrecio: DetallePersona['conPrecio'] = [];
  const sinPrecio: DetallePersona['sinPrecio'] = [];
  for (const g of salida.gastos) {
    if (!g.asignados.includes(participanteId)) continue;
    const parte = porGasto.get(g.id)?.get(participanteId);
    if (g.precioUnitario === null || parte === undefined) sinPrecio.push({ gasto: g, compartidoCon: otros(g) });
    else conPrecio.push({ gasto: g, parte, compartidoCon: otros(g) });
  }
  const descuentos: DetallePersona['descuentos'] = [];
  for (const d of salida.descuentos) {
    const parte = porDescuento.get(d.id)?.get(participanteId);
    if (parte) descuentos.push({ descuento: d, parte });
  }
  const total = conPrecio.reduce((a, x) => a + x.parte, 0) + descuentos.reduce((a, x) => a + x.parte, 0);
  return { conPrecio, sinPrecio, descuentos, total };
}

export function calcular(salida: Salida): Resultado {
  const validacion = validar(salida);
  const consumo = new Map<string, Centavos>(salida.participantes.map((p) => [p.id, 0]));
  const sumar = (id: string, v: Centavos) => consumo.set(id, (consumo.get(id) ?? 0) + v);

  const { porGasto, porDescuento } = repartos(salida);
  porGasto.forEach((partes) => partes.forEach((v, id) => sumar(id, v)));
  porDescuento.forEach((partes) => partes.forEach((v, id) => sumar(id, v)));

  const pagado = new Map<string, Centavos>(salida.participantes.map((p) => [p.id, 0]));
  for (const p of pagosEfectivos(salida)) pagado.set(p.participanteId, (pagado.get(p.participanteId) ?? 0) + p.monto);

  const lineas: Linea[] = salida.participantes.map((p) => {
    const c = consumo.get(p.id) ?? 0;
    const pg = pagado.get(p.id) ?? 0;
    return { participanteId: p.id, nombre: p.nombre, consumido: c, pagado: pg, saldo: pg - c };
  });

  return {
    totalConsumido: lineas.reduce((a, l) => a + l.consumido, 0),
    totalPagado: lineas.reduce((a, l) => a + l.pagado, 0),
    lineas,
    transferencias: liquidar(lineas),
    validacion,
  };
}

/**
 * Greedy: el que más debe le paga al que más tiene a favor.
 * Si los pagos no cubren lo consumido, el faltante queda como deuda sin acreedor
 * (se informa en las advertencias, no se inventan transferencias).
 */
export function liquidar(lineas: Linea[]): Transferencia[] {
  const deudores = lineas.filter((l) => l.saldo < 0).map((l) => ({ id: l.participanteId, v: -l.saldo }));
  const acreedores = lineas.filter((l) => l.saldo > 0).map((l) => ({ id: l.participanteId, v: l.saldo }));
  const res: Transferencia[] = [];
  const porMayor = (a: { v: number }, b: { v: number }) => b.v - a.v;

  while (deudores.length && acreedores.length) {
    deudores.sort(porMayor);
    acreedores.sort(porMayor);
    const d = deudores[0];
    const a = acreedores[0];
    const monto = Math.min(d.v, a.v);
    res.push({ de: d.id, para: a.id, monto });
    d.v -= monto;
    a.v -= monto;
    if (d.v === 0) deudores.shift();
    if (a.v === 0) acreedores.shift();
  }
  return res;
}
