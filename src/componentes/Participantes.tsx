import { useState } from 'react';
import { nuevoId } from '../almacen';
import type { Salida } from '../logica/tipos';
import { Vacio } from './comunes';

export function Participantes({ salida, actualizar, bloqueada }: PropsSeccion) {
  const [nombre, setNombre] = useState('');

  const agregar = () => {
    const n = nombre.trim();
    if (!n) return;
    actualizar((s) => ({ ...s, participantes: [...s.participantes, { id: nuevoId(), nombre: n }] }));
    setNombre('');
  };

  const enUso = (id: string) =>
    salida.gastos.some((g) => g.asignados.includes(id) || g.pagadoPor === id) ||
    salida.pagos.some((p) => p.participanteId === id);

  return (
    <section>
      {!bloqueada && (
        <form
          className="fila-form"
          onSubmit={(e) => {
            e.preventDefault();
            agregar();
          }}
        >
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre o apodo" />
          <button className="btn" disabled={!nombre.trim()}>
            Agregar
          </button>
        </form>
      )}
      {salida.participantes.length === 0 ? (
        <Vacio>Agregá a los que fueron a la salida.</Vacio>
      ) : (
        <ul className="lista">
          {salida.participantes.map((p) => (
            <li key={p.id} className="item">
              <span className="item-titulo">{p.nombre}</span>
              {!bloqueada && (
                <button
                  className="btn-link peligro"
                  disabled={enUso(p.id)}
                  title={enUso(p.id) ? 'Tiene gastos o pagos asignados' : 'Quitar'}
                  onClick={() => actualizar((s) => ({ ...s, participantes: s.participantes.filter((x) => x.id !== p.id) }))}
                >
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface PropsSeccion {
  salida: Salida;
  actualizar: (cambio: (s: Salida) => Salida) => void;
  bloqueada: boolean;
}
