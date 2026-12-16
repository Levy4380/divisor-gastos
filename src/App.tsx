import { useState } from 'react';
import { nuevoId, useSalidas } from './almacen';
import { Descuentos } from './componentes/Descuentos';
import { Gastos } from './componentes/Gastos';
import { Pagos } from './componentes/Pagos';
import { Participantes } from './componentes/Participantes';
import { Resultado } from './componentes/Resultado';
import { Tickets } from './componentes/Tickets';
import { Hoja, Vacio } from './componentes/comunes';
import { calcular } from './logica/calculo';
import { formatear } from './logica/dinero';
import { salidaEjemplo } from './logica/ejemplo';
import type { Salida } from './logica/tipos';

const SECCIONES = [
  { id: 'participantes', nombre: 'Gente', Componente: Participantes },
  { id: 'gastos', nombre: 'Gastos', Componente: Gastos },
  { id: 'descuentos', nombre: 'Desc.', Componente: Descuentos },
  { id: 'tickets', nombre: 'Tickets', Componente: Tickets },
  { id: 'pagos', nombre: 'Pagos', Componente: Pagos },
  { id: 'resultado', nombre: 'Final', Componente: Resultado },
] as const;

type IdSeccion = (typeof SECCIONES)[number]['id'];

export default function App() {
  const { salidas, actualizar, agregar, borrar } = useSalidas();
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const abierta = salidas.find((s) => s.id === abiertaId);

  if (abierta) {
    return (
      <VistaSalida
        salida={abierta}
        actualizar={(c) => actualizar(abierta.id, c)}
        onVolver={() => setAbiertaId(null)}
        onBorrar={() => {
          borrar(abierta.id);
          setAbiertaId(null);
        }}
      />
    );
  }

  return (
    <ListaSalidas
      salidas={salidas}
      onAbrir={setAbiertaId}
      onCrear={(s) => {
        agregar(s);
        setAbiertaId(s.id);
      }}
    />
  );
}

function ListaSalidas({ salidas, onAbrir, onCrear }: { salidas: Salida[]; onAbrir: (id: string) => void; onCrear: (s: Salida) => void }) {
  const [nombre, setNombre] = useState('');
  const hoy = new Date().toLocaleDateString('sv-SE');

  return (
    <div className="app">
      <header className="cabecera">
        <h1>Divisor de gastos</h1>
      </header>
      <main>
        <form
          className="fila-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return;
            onCrear({
              id: nuevoId(),
              nombre: nombre.trim(),
              fecha: hoy,
              estado: 'abierta',
              participantes: [],
              tickets: [],
              gastos: [],
              descuentos: [],
              pagos: [],
            });
            setNombre('');
          }}
        >
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nueva salida (ej: Birras viernes)" />
          <button className="btn" disabled={!nombre.trim()}>
            Crear
          </button>
        </form>

        {salidas.length === 0 && <Vacio>Todavía no hay salidas.</Vacio>}
        <ul className="lista">
          {salidas.map((s) => {
            const r = calcular(s);
            return (
              <li key={s.id} className="item item-clic" onClick={() => onAbrir(s.id)}>
                <div className="item-cuerpo">
                  <span className="item-titulo">{s.nombre}</span>
                  <span className="item-sub">
                    {s.fecha.split('-').reverse().join('/')} · {s.participantes.length} personas
                  </span>
                </div>
                <div className="item-fin">
                  {r.validacion.errores.length === 0 && <span className="monto">{formatear(r.totalConsumido)}</span>}
                  <span className={`etiqueta ${s.estado === 'finalizada' ? 'ok' : ''}`}>{s.estado}</span>
                </div>
              </li>
            );
          })}
        </ul>

        {!salidas.some((s) => s.id === 'ejemplo-patagonia') && (
          <button className="btn-link centrado" onClick={() => onCrear(salidaEjemplo())}>
            Cargar ejemplo: Patagonia 15/12
          </button>
        )}
      </main>
    </div>
  );
}

function VistaSalida({
  salida,
  actualizar,
  onVolver,
  onBorrar,
}: {
  salida: Salida;
  actualizar: (c: (s: Salida) => Salida) => void;
  onVolver: () => void;
  onBorrar: () => void;
}) {
  const [seccion, setSeccion] = useState<IdSeccion>(salida.participantes.length ? 'gastos' : 'participantes');
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const bloqueada = salida.estado === 'finalizada';
  const actual = SECCIONES.find((s) => s.id === seccion)!;
  const sinPrecio = salida.gastos.filter((g) => g.precioUnitario === null).length;

  return (
    <div className="app">
      <header className="cabecera">
        <button className="btn-icono" onClick={onVolver} aria-label="Volver">
          ←
        </button>
        <div className="cabecera-texto">
          <h1>{salida.nombre}</h1>
          <span>
            {salida.fecha.split('-').reverse().join('/')}
            {bloqueada && ' · finalizada'}
          </span>
        </div>
        <button className="btn-icono" aria-label="Borrar salida" title="Borrar salida" onClick={() => setConfirmarBorrado(true)}>
          🗑
        </button>
      </header>
      {confirmarBorrado && (
        <Hoja titulo="Borrar salida" onCerrar={() => setConfirmarBorrado(false)}>
          <p>¿Borrar "{salida.nombre}" con todos sus gastos y pagos? No se puede deshacer.</p>
          <div className="acciones">
            <button className="btn btn-secundario" onClick={() => setConfirmarBorrado(false)}>
              Cancelar
            </button>
            <button className="btn btn-peligro" onClick={onBorrar}>
              Borrar
            </button>
          </div>
        </Hoja>
      )}
      <nav className="pestanas">
        {SECCIONES.map((s) => (
          <button key={s.id} className={s.id === seccion ? 'activa' : ''} onClick={() => setSeccion(s.id)}>
            {s.nombre}
            {s.id === 'gastos' && sinPrecio > 0 && <span className="punto" />}
          </button>
        ))}
      </nav>
      <main>
        {bloqueada && seccion !== 'resultado' && <p className="aviso">La salida está finalizada. Reabrila desde "Final" para editar.</p>}
        <actual.Componente salida={salida} actualizar={actualizar} bloqueada={bloqueada} />
      </main>
    </div>
  );
}
