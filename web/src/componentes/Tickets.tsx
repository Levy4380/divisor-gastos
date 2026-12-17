import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { formatear, sumaTicket, type Ticket } from '@divisor/logica';
import { nuevoId } from '../almacen';
import { Hoja, InputDinero, Vacio } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Tickets({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [editando, setEditando] = useState<Ticket | null>(null);

  const guardar = (t: Ticket) => {
    actualizar((s) => {
      const existe = s.tickets.some((x) => x.id === t.id);
      return { ...s, tickets: existe ? s.tickets.map((x) => (x.id === t.id ? t : x)) : [...s.tickets, t] };
    });
    setEditando(null);
  };

  // Al borrar un ticket, sus gastos, descuentos y pagos quedan sin ticket.
  const borrar = (id: string) => {
    actualizar((s) => ({
      ...s,
      tickets: s.tickets.filter((t) => t.id !== id),
      gastos: s.gastos.map((g) => (g.ticketId === id ? { ...g, ticketId: null } : g)),
      descuentos: s.descuentos.map((d) => (d.ticketId === id ? { ...d, ticketId: null } : d)),
      pagos: s.pagos.map((p) => (p.ticketId === id ? { ...p, ticketId: null } : p)),
    }));
    setEditando(null);
  };

  return (
    <>
      {!bloqueada && (
        <button className="btn btn-bloque" onClick={() => setEditando({ id: nuevoId(), nombre: '', total: null })}>
          <Plus size={20} />
          Agregar ticket
        </button>
      )}
      {salida.tickets.length === 0 && (
        <Vacio>Un ticket agrupa gastos y sirve para controlar que la suma coincida con lo que cobraron.</Vacio>
      )}
      <ul className="lista">
        {salida.tickets.map((t) => {
          const { cantidad, suma, estado } = resumenTicket(salida, t);
          return (
            <li key={t.id} className={`item ${bloqueada ? '' : 'item-clic'}`} onClick={() => !bloqueada && setEditando(t)}>
              <div className="item-cuerpo">
                <span className="item-titulo">{t.nombre}</span>
                <span className="item-sub">
                  {cantidad} gasto{cantidad === 1 ? '' : 's'} · {t.total === null ? `suman ${formatear(suma)}` : `total ${formatear(t.total)}`}
                </span>
              </div>
              <div className="item-fin">
                <span className={`etiqueta ${estado === 'cierra' ? 'ok' : ''}`}>{estado}</span>
                {!bloqueada && (
                  <button
                    className="btn-icono"
                    aria-label={`Editar ${t.nombre}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditando(t);
                    }}
                  >
                    <Pencil size={19} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!bloqueada && salida.tickets.length > 0 && <p className="nota-suave">Tocá un ticket para editarlo o borrarlo.</p>}
      {editando && (
        <FormTicket
          ticket={editando}
          salida={salida}
          esNuevo={!salida.tickets.some((t) => t.id === editando.id)}
          onGuardar={guardar}
          onBorrar={borrar}
          onCerrar={() => setEditando(null)}
        />
      )}
    </>
  );
}

function resumenTicket(salida: PropsSeccion['salida'], t: Ticket) {
  const cantidad = salida.gastos.filter((g) => g.ticketId === t.id).length;
  const suma = sumaTicket(salida, t.id);
  const estado = t.total === null ? 'sin total' : t.total === suma ? 'cierra' : 'no cierra';
  return { cantidad, suma, estado };
}

function FormTicket({
  ticket,
  salida,
  esNuevo,
  onGuardar,
  onBorrar,
  onCerrar,
}: {
  ticket: Ticket;
  salida: PropsSeccion['salida'];
  esNuevo: boolean;
  onGuardar: (t: Ticket) => void;
  onBorrar: (id: string) => void;
  onCerrar: () => void;
}) {
  const [t, setT] = useState(ticket);
  const [totalValido, setTotalValido] = useState(true);
  const puedeGuardar = t.nombre.trim() !== '' && totalValido;
  const { cantidad, suma } = resumenTicket(salida, t);
  const descuentos = salida.descuentos.filter((d) => d.ticketId === t.id).length;
  const usos = cantidad + descuentos + salida.pagos.filter((p) => p.ticketId === t.id).length;

  return (
    <Hoja
      titulo={esNuevo ? 'Nuevo ticket' : 'Editar ticket'}
      onCerrar={onCerrar}
      acciones={
        <>
          {!esNuevo && (
            <button type="button" className="btn btn-peligro" onClick={() => onBorrar(t.id)}>
              <Trash2 size={19} />
              Borrar
            </button>
          )}
          <button className="btn principal" type="submit" form="form-ticket" disabled={!puedeGuardar}>
            Guardar
          </button>
        </>
      }
    >
      <form
        id="form-ticket"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeGuardar) onGuardar({ ...t, nombre: t.nombre.trim() });
        }}
      >
        <label>
          Nombre
          <input value={t.nombre} onChange={(e) => setT({ ...t, nombre: e.target.value })} placeholder="Mesa 23, barra…" />
        </label>
        <label>
          Total del ticket (opcional)
          <InputDinero
            valor={t.total}
            placeholder="lo que dice el ticket"
            onCambio={(v, ok) => {
              setTotalValido(ok);
              if (ok) setT((x) => ({ ...x, total: v }));
            }}
          />
        </label>
        {!esNuevo && (cantidad > 0 || descuentos > 0) && (
          <p className={`aviso ${t.total !== null && t.total === suma ? 'ok' : ''}`}>
            {cantidad} gasto{cantidad === 1 ? '' : 's'}
            {descuentos > 0 && ` y ${descuentos} descuento${descuentos === 1 ? '' : 's'}`} suman {formatear(suma)}
            {t.total === null ? '.' : t.total === suma ? ': cierra.' : `: no cierra (diferencia ${formatear(t.total - suma)}).`}
          </p>
        )}
        {!esNuevo && usos > 0 && <p className="nota-suave" style={{ margin: 0 }}>Si lo borrás, sus gastos y pagos quedan sin ticket.</p>}
      </form>
    </Hoja>
  );
}
