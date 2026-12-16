import { useState } from 'react';
import { nuevoId } from '../almacen';
import { totalGasto } from '../logica/calculo';
import { formatear } from '../logica/dinero';
import type { Gasto } from '../logica/tipos';
import { ElegirParticipantes, ElegirTicket, Hoja, InputDinero, Vacio, nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

export function Gastos({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [editando, setEditando] = useState<Gasto | null>(null);

  const nuevo = (): Gasto => ({
    id: nuevoId(),
    descripcion: '',
    cantidad: 1,
    precioUnitario: null,
    asignados: [],
    ticketId: salida.tickets.length === 1 ? salida.tickets[0].id : null,
    pagadoPor: null,
  });

  const guardar = (g: Gasto) => {
    actualizar((s) => {
      const existe = s.gastos.some((x) => x.id === g.id);
      return { ...s, gastos: existe ? s.gastos.map((x) => (x.id === g.id ? g : x)) : [...s.gastos, g] };
    });
    setEditando(null);
  };

  const borrar = (id: string) => {
    actualizar((s) => ({
      ...s,
      gastos: s.gastos.filter((g) => g.id !== id),
      descuentos: s.descuentos.map((d) => ({ ...d, gastoIds: d.gastoIds.filter((x) => x !== id) })),
    }));
    setEditando(null);
  };

  const duplicar = (g: Gasto) => {
    actualizar((s) => {
      const i = s.gastos.findIndex((x) => x.id === g.id);
      const copia = { ...g, id: nuevoId(), pagadoPor: null };
      const gastos = [...s.gastos];
      gastos.splice(i + 1, 0, copia);
      return { ...s, gastos };
    });
  };

  const sinPrecio = salida.gastos.filter((g) => g.precioUnitario === null).length;

  return (
    <section>
      {!bloqueada && (
        <button className="btn btn-bloque" onClick={() => setEditando(nuevo())} disabled={salida.participantes.length === 0}>
          + Agregar gasto
        </button>
      )}
      {salida.participantes.length === 0 && <Vacio>Primero agregá participantes.</Vacio>}
      {sinPrecio > 0 && (
        <p className="aviso">
          {sinPrecio === 1 ? 'Hay 1 gasto sin precio.' : `Hay ${sinPrecio} gastos sin precio.`} Completalos cuando llegue el
          ticket.
        </p>
      )}
      <ul className="lista">
        {salida.gastos.map((g) => {
          const t = totalGasto(g);
          return (
            <li key={g.id} className="item item-clic" onClick={() => !bloqueada && setEditando(g)}>
              <div className="item-cuerpo">
                <span className="item-titulo">
                  {g.cantidad > 1 && <b>{g.cantidad}× </b>}
                  {g.descripcion}
                </span>
                <span className="item-sub">
                  {g.asignados.map((id) => nombreDe(salida.participantes, id)).join(' + ') || 'Sin asignar'}
                  {g.pagadoPor && ` · pagó ${nombreDe(salida.participantes, g.pagadoPor)}`}
                  {g.ticketId && ` · ${salida.tickets.find((t) => t.id === g.ticketId)?.nombre ?? ''}`}
                </span>
              </div>
              <div className="item-fin">
                {t === null ? <span className="etiqueta">sin precio</span> : <span className="monto">{formatear(t)}</span>}
                {!bloqueada && (
                  <button
                    className="btn-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicar(g);
                    }}
                    aria-label="Duplicar"
                    title="Duplicar"
                  >
                    ⧉
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {editando && (
        <FormGasto
          gasto={editando}
          salida={salida}
          esNuevo={!salida.gastos.some((g) => g.id === editando.id)}
          onGuardar={guardar}
          onBorrar={borrar}
          onCerrar={() => setEditando(null)}
        />
      )}
    </section>
  );
}

function FormGasto({
  gasto,
  salida,
  esNuevo,
  onGuardar,
  onBorrar,
  onCerrar,
}: {
  gasto: Gasto;
  salida: PropsSeccion['salida'];
  esNuevo: boolean;
  onGuardar: (g: Gasto) => void;
  onBorrar: (id: string) => void;
  onCerrar: () => void;
}) {
  const [g, setG] = useState(gasto);
  const [precioValido, setPrecioValido] = useState(true);
  const set = (cambio: Partial<Gasto>) => setG((x) => ({ ...x, ...cambio }));
  const puedeGuardar = g.descripcion.trim() !== '' && g.cantidad >= 1 && precioValido;

  return (
    <Hoja titulo={esNuevo ? 'Nuevo gasto' : 'Editar gasto'} onCerrar={onCerrar}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeGuardar) onGuardar({ ...g, descripcion: g.descripcion.trim() });
        }}
      >
        <label>
          Qué es
          <input autoFocus={esNuevo} value={g.descripcion} onChange={(e) => set({ descripcion: e.target.value })} placeholder="Pinta, refill, papas…" />
        </label>
        <div className="fila">
          <label className="angosto">
            Cant.
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={g.cantidad}
              onChange={(e) => set({ cantidad: Math.max(1, parseInt(e.target.value, 10) || 1) })}
            />
          </label>
          <label>
            Precio unitario <small>(opcional)</small>
            <InputDinero
              valor={g.precioUnitario}
              placeholder="sin precio"
              onCambio={(v, ok) => {
                setPrecioValido(ok);
                if (ok) set({ precioUnitario: v });
              }}
            />
          </label>
        </div>
        <div className="campo">
          <span>De quién es</span>
          <ElegirParticipantes participantes={salida.participantes} elegidos={g.asignados} onCambio={(asignados) => set({ asignados })} />
          {g.asignados.length > 1 && <small>Se divide en partes iguales entre {g.asignados.length}.</small>}
        </div>
        <label>
          Ticket
          <ElegirTicket tickets={salida.tickets} valor={g.ticketId} onCambio={(ticketId) => set({ ticketId })} />
        </label>
        <label>
          ¿Ya lo pagó alguien aparte?
          <select value={g.pagadoPor ?? ''} onChange={(e) => set({ pagadoPor: e.target.value || null })}>
            <option value="">No, se paga con el ticket / al final</option>
            {salida.participantes.map((p) => (
              <option key={p.id} value={p.id}>
                Sí, lo pagó {p.nombre}
              </option>
            ))}
          </select>
        </label>
        <div className="acciones">
          {!esNuevo && (
            <button type="button" className="btn btn-peligro" onClick={() => onBorrar(g.id)}>
              Borrar
            </button>
          )}
          <button className="btn" disabled={!puedeGuardar}>
            Guardar
          </button>
        </div>
      </form>
    </Hoja>
  );
}
