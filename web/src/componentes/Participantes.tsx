import { useState } from 'react';
import { Eye, Plus, UserMinus } from 'lucide-react';
import { detallePersona, formatear, type Participante, type Salida } from '@divisor/logica';
import { nuevoId } from '../almacen';
import { Hoja, Segmentado, Vacio, nombreDe } from './comunes';

export function Participantes({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [nombre, setNombre] = useState('');
  const [viendo, setViendo] = useState<Participante | null>(null);

  const agregar = () => {
    const n = nombre.trim();
    if (!n) return;
    actualizar((s) => ({ ...s, participantes: [...s.participantes, { id: nuevoId(), nombre: n }] }));
    setNombre('');
  };

  const cantidadGastos = (id: string) => salida.gastos.filter((g) => g.asignados.includes(id)).length;
  const enUso = (id: string) =>
    salida.gastos.some((g) => g.asignados.includes(id) || g.pagadoPor === id) ||
    salida.pagos.some((p) => p.participanteId === id);

  return (
    <>
      {!bloqueada && (
        <form
          className="fila-form"
          onSubmit={(e) => {
            e.preventDefault();
            agregar();
          }}
        >
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre o apodo" aria-label="Nombre o apodo" />
          <button className="btn" disabled={!nombre.trim()}>
            <Plus size={20} />
            Agregar
          </button>
        </form>
      )}
      {salida.participantes.length === 0 ? (
        <Vacio>Agregá a los que fueron a la salida.</Vacio>
      ) : (
        <ul className="lista">
          {salida.participantes.map((p) => {
            const n = cantidadGastos(p.id);
            const ocupado = enUso(p.id);
            return (
              <li key={p.id} className="item">
                <div className="item-cuerpo">
                  <span className="item-titulo">{p.nombre}</span>
                  <span className="item-sub">{n === 0 ? 'Sin gastos asignados' : `Asignado a ${n} gasto${n === 1 ? '' : 's'}`}</span>
                </div>
                <div className="item-fin">
                  <button className="btn-icono marca" aria-label={`Ver gastos de ${p.nombre}`} title="Ver sus gastos" onClick={() => setViendo(p)}>
                    <Eye size={21} />
                  </button>
                  {!bloqueada && (
                    <button
                      className="btn-icono peligro"
                      disabled={ocupado}
                      aria-label={`Quitar a ${p.nombre}`}
                      title={ocupado ? 'Tiene gastos o pagos asignados' : 'Quitar'}
                      onClick={() => actualizar((s) => ({ ...s, participantes: s.participantes.filter((x) => x.id !== p.id) }))}
                    >
                      <UserMinus size={21} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!bloqueada && salida.participantes.some((p) => enUso(p.id)) && (
        <p className="nota-suave">El botón de quitar queda deshabilitado si la persona tiene gastos o pagos.</p>
      )}
      {viendo && <HojaPersona salida={salida} persona={viendo} onCerrar={() => setViendo(null)} />}
    </>
  );
}

function HojaPersona({ salida, persona, onCerrar }: { salida: Salida; persona: Participante; onCerrar: () => void }) {
  const d = detallePersona(salida, persona.id);
  const [pestana, setPestana] = useState<'con' | 'sin'>(d.conPrecio.length === 0 && d.sinPrecio.length > 0 ? 'sin' : 'con');
  const con = (ids: string[]) => (ids.length ? `Con ${ids.map((id) => nombreDe(salida.participantes, id)).join(', ')}` : `Solo ${persona.nombre}`);

  return (
    <Hoja titulo={`Gastos de ${persona.nombre}`} onCerrar={onCerrar}>
      <div className="resumen-persona">
        <span className="item-sub">Su parte hasta ahora</span>
        <span className="monto" style={{ fontSize: '1.15rem' }}>
          {formatear(d.total)}
        </span>
      </div>
      <Segmentado
        valor={pestana}
        onCambio={setPestana}
        opciones={[
          { id: 'con', texto: `Con precio · ${d.conPrecio.length}` },
          { id: 'sin', texto: `Sin precio · ${d.sinPrecio.length}` },
        ]}
      />
      {pestana === 'con' ? (
        d.conPrecio.length === 0 ? (
          <Vacio>Todavía no tiene gastos con precio.</Vacio>
        ) : (
          <div>
            {d.conPrecio.map(({ gasto, parte, compartidoCon }) => (
              <div key={gasto.id} className="renglon">
                <div className="item-cuerpo">
                  <span className="item-titulo">
                    {gasto.cantidad > 1 && `${gasto.cantidad}× `}
                    {gasto.descripcion}
                  </span>
                  <span className="item-sub">{compartidoCon.length ? `${con(compartidoCon)} · su parte` : con(compartidoCon)}</span>
                </div>
                <span className="monto">{formatear(parte)}</span>
              </div>
            ))}
            {d.descuentos.map(({ descuento, parte }) => (
              <div key={descuento.id} className="renglon">
                <div className="item-cuerpo">
                  <span className="item-titulo">{descuento.descripcion}</span>
                  <span className="item-sub">Su parte del descuento</span>
                </div>
                <span className="monto descuento">{formatear(parte)}</span>
              </div>
            ))}
          </div>
        )
      ) : d.sinPrecio.length === 0 ? (
        <Vacio>No tiene gastos sin precio.</Vacio>
      ) : (
        <div>
          {d.sinPrecio.map(({ gasto, compartidoCon }) => (
            <div key={gasto.id} className="renglon">
              <div className="item-cuerpo">
                <span className="item-titulo">{gasto.descripcion}</span>
                <span className="item-sub">{con(compartidoCon)}</span>
              </div>
              <span className="etiqueta">sin precio</span>
            </div>
          ))}
        </div>
      )}
      {pestana === 'con' && d.sinPrecio.length > 0 && (
        <p className="nota-suave" style={{ margin: 0 }}>
          No incluye {d.sinPrecio.length === 1 ? '1 gasto sin precio' : `${d.sinPrecio.length} gastos sin precio`}.
        </p>
      )}
    </Hoja>
  );
}

export interface PropsSeccion {
  salida: Salida;
  actualizar: (cambio: (s: Salida) => Salida) => void;
  bloqueada: boolean;
}
