import { z } from 'zod';
import type { Salida } from './tipos';

/** Validación de forma de una Salida (lo que llega por la API o de un import). */
const id = z.string().min(1).max(100);
const centavos = z.number().int().safe();
const texto = (max: number) => z.string().max(max);

export const esquemaSalida = z
  .object({
    id,
    nombre: texto(120).min(1),
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    estado: z.enum(['abierta', 'finalizada']),
    participantes: z.array(z.object({ id, nombre: texto(60).min(1) })).max(100),
    tickets: z.array(z.object({ id, nombre: texto(80).min(1), total: centavos.nullable() })).max(50),
    gastos: z
      .array(
        z.object({
          id,
          descripcion: texto(120).min(1),
          cantidad: z.number().int().min(1).max(10_000),
          precioUnitario: centavos.nonnegative().nullable(),
          asignados: z.array(id).max(100),
          ticketId: id.nullable(),
          pagadoPor: id.nullable(),
        }),
      )
      .max(1000),
    descuentos: z
      .array(
        z.object({
          id,
          descripcion: texto(120).min(1),
          tipo: z.enum(['monto', 'porcentaje']),
          valor: z.number().nonnegative().max(1e12),
          gastoIds: z.array(id).max(1000),
          ticketId: id.nullable(),
        }),
      )
      .max(100),
    pagos: z
      .array(
        z.object({
          id,
          participanteId: id,
          monto: centavos,
          ticketId: id.nullable(),
          nota: texto(200),
        }),
      )
      .max(500),
  })
  .superRefine((s, ctx) => {
    // Las referencias tienen que apuntar a cosas que existen en la misma salida.
    const personas = new Set(s.participantes.map((p) => p.id));
    const tickets = new Set(s.tickets.map((t) => t.id));
    const gastos = new Set(s.gastos.map((g) => g.id));
    const mal = (msg: string) => ctx.addIssue({ code: 'custom', message: msg });

    for (const g of s.gastos) {
      if (g.asignados.some((a) => !personas.has(a))) mal(`El gasto ${g.id} tiene un asignado inexistente`);
      if (g.pagadoPor && !personas.has(g.pagadoPor)) mal(`El gasto ${g.id} tiene un pagador inexistente`);
      if (g.ticketId && !tickets.has(g.ticketId)) mal(`El gasto ${g.id} apunta a un ticket inexistente`);
    }
    for (const d of s.descuentos) {
      if (d.gastoIds.some((x) => !gastos.has(x))) mal(`El descuento ${d.id} apunta a un gasto inexistente`);
      if (d.ticketId && !tickets.has(d.ticketId)) mal(`El descuento ${d.id} apunta a un ticket inexistente`);
      if (d.tipo === 'monto' && !Number.isInteger(d.valor)) mal(`El descuento ${d.id} debe estar en centavos enteros`);
    }
    for (const p of s.pagos) {
      if (!personas.has(p.participanteId)) mal(`El pago ${p.id} es de un participante inexistente`);
      if (p.ticketId && !tickets.has(p.ticketId)) mal(`El pago ${p.id} apunta a un ticket inexistente`);
    }
  });

export function validarForma(datos: unknown): { ok: true; salida: Salida } | { ok: false; errores: string[] } {
  const r = esquemaSalida.safeParse(datos);
  if (r.success) return { ok: true, salida: r.data };
  return { ok: false, errores: r.error.issues.slice(0, 10).map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)) };
}
