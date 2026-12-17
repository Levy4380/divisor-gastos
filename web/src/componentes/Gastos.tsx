import { useState } from 'react';
import { CopyPlus, Plus, Trash2 } from 'lucide-react';
import { totalGasto, formatear, type Gasto } from '@divisor/logica';
import { nuevoId } from '../almacen';
import { ElegirParticipantes, ElegirTicket, Hoja, InputDinero, Segmentado, Vacio, nombreDe } from './comunes';
import type { PropsSeccion } from './Participantes';

type Pestana = 'con' | 'sin';

export function Gastos({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [editando, setEditando] = useState<Gasto | null>(null);
  const [pestana, setPestana] = useState<Pestana>('con');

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
    // Mostrar la pestaña donde quedó el gasto.
    setPestana(g.precioUnitario === null ? 'sin' : 'con');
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

  const conPrecio = salida.gastos.filter((g) => g.precioUnitario !== null);
  const sinPrecio = salida.gastos.filter((g) => g.precioUnitario === null);
  const visibles = pestana === 'con' ? conPrecio : sinPrecio;

  return (
    <>
      {!bloqueada && (
        <button className="btn btn-bloque" onClick={() => setEditando(nuevo())} disabled={salida.participantes.length === 0}>
          <Plus size={20} />
          Agregar gasto
        </button>
      )}
      {salida.participantes.length === 0 ? (
        <Vacio>Primero agregá a la gente en "Gente".</Vacio>
      ) : (
        salida.gastos.length > 0 && (
          <Segmentado
            valor={pestana}
            onCambio={setPestana}
            opciones={[
              { id: 'con', texto: `Con precio · ${conPrecio.length}` },
              { id: 'sin', texto: `Sin precio · ${sinPrecio.length}` },
            ]}
          />
        )
      )}
      {salida.participantes.length > 0 && salida.gastos.length === 0 && <Vacio>Todavía no hay gastos.</Vacio>}
      {salida.gastos.length > 0 && visibles.length === 0 && (
        <Vacio>{pestana === 'con' ? 'Ningún gasto tiene precio todavía.' : 'Todos los gastos tienen precio.'}</Vacio>
      )}
      <ul className="lista">
        {visibles.map((g) => {
          const t = totalGasto(g);
          return (
            <li key={g.id} className={`item ${bloqueada ? '' : 'item-clic'}`} onClick={() => !bloqueada && setEditando(g)}>
              <div className="item-cuerpo">
                <span className="item-titulo">
                  {g.cantidad > 1 && `${g.cantidad}× `}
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
                    className="btn-icono"
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicar(g);
                    }}
                    aria-label={`Duplicar ${g.descripcion}`}
                    title="Duplicar"
                  >
                    <CopyPlus size={20} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {pestana === 'sin' && sinPrecio.length > 0 && (
        <p className="nota-suave">Tocá un gasto para cargarle el precio. Mientras quede alguno acá, no se puede finalizar.</p>
      )}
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
    </>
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
  const [cantidad, setCantidad] = useState(String(gasto.cantidad));
  const [precioValido, setPrecioValido] = useState(true);
  const set = (cambio: Partial<Gasto>) => setG((x) => ({ ...x, ...cambio }));
  const cant = parseInt(cantidad, 10);
  const puedeGuardar = g.descripcion.trim() !== '' && cant >= 1 && precioValido;

  return (
    <Hoja
      titulo={esNuevo ? 'Nuevo gasto' : 'Editar gasto'}
      onCerrar={onCerrar}
      acciones={
        <>
          {!esNuevo && (
            <button type="button" className="btn btn-peligro" onClick={() => onBorrar(g.id)}>
              <Trash2 size={19} />
              Borrar
            </button>
          )}
          <button className="btn principal" type="submit" form="form-gasto" disabled={!puedeGuardar}>
            Guardar
          </button>
        </>
      }
    >
      <form
        id="form-gasto"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (puedeGuardar) onGuardar({ ...g, descripcion: g.descripcion.trim(), cantidad: cant });
        }}
      >
        <label>
          Qué es
          <input value={g.descripcion} onChange={(e) => set({ descripcion: e.target.value })} placeholder="Pinta, refill, papas…" />
        </label>
        <div className="fila">
          <label className="angosto">
            Cant.
            <input inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, '').slice(0, 5))} />
          </label>
          <label>
            Precio unitario (opcional)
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
          {g.asignados.length > 1 && <span>Se divide en partes iguales entre {g.asignados.length}.</span>}
        </div>
        <label>
          Ticket
          <ElegirTicket tickets={salida.tickets} valor={g.ticketId} onCambio={(ticketId) => set({ ticketId })} />
        </label>
        <label>
          ¿Ya lo pagó alguien aparte?
          <select value={g.pagadoPor ?? ''} onChange={(e) => set({ pagadoPor: e.target.value || null })}>
            <option value="">No, se paga con el ticket o al final</option>
            {salida.participantes.map((p) => (
              <option key={p.id} value={p.id}>
                Sí, lo pagó {p.nombre}
              </option>
            ))}
          </select>
        </label>
      </form>
    </Hoja>
  );
}
