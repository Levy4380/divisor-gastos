/** Todos los montos se guardan en centavos enteros. */
export type Centavos = number;

export interface Participante {
  id: string;
  nombre: string;
}

export interface Ticket {
  id: string;
  nombre: string;
  /** Total impreso en el ticket, para controlar contra la suma de sus gastos. */
  total: Centavos | null;
}

export interface Gasto {
  id: string;
  descripcion: string;
  cantidad: number;
  /** null = todavía sin precio (esperando el ticket). */
  precioUnitario: Centavos | null;
  /** Ids de participantes; se divide en partes iguales. */
  asignados: string[];
  ticketId: string | null;
  /** Si ya lo pagó alguien por fuera (genera un pago automático). */
  pagadoPor: string | null;
}

export type TipoDescuento = 'monto' | 'porcentaje';

export interface Descuento {
  id: string;
  descripcion: string;
  tipo: TipoDescuento;
  /** Centavos si es 'monto'; porcentaje (0–100) si es 'porcentaje'. */
  valor: number;
  /** Gastos a los que se aplica. */
  gastoIds: string[];
  ticketId: string | null;
}

export interface Pago {
  id: string;
  participanteId: string;
  monto: Centavos;
  ticketId: string | null;
  nota: string;
}

export type EstadoSalida = 'abierta' | 'finalizada';

export interface Salida {
  id: string;
  nombre: string;
  fecha: string; // YYYY-MM-DD
  estado: EstadoSalida;
  participantes: Participante[];
  tickets: Ticket[];
  gastos: Gasto[];
  descuentos: Descuento[];
  pagos: Pago[];
}
