import { useState, type ReactNode } from 'react';
import type { Salida } from '@divisor/logica';
import { Descuentos } from './Descuentos';
import { Gastos } from './Gastos';
import { Pagos } from './Pagos';
import { Participantes } from './Participantes';
import { Resultado } from './Resultado';
import { Tickets } from './Tickets';
import { Hoja } from './comunes';
import { ArrowLeft, Trash2 } from 'lucide-react';

const SECCIONES = [
  { id: 'participantes', nombre: 'Gente', Componente: Participantes },
  { id: 'gastos', nombre: 'Gastos', Componente: Gastos },
  { id: 'descuentos', nombre: 'Desc.', Componente: Descuentos },
  { id: 'tickets', nombre: 'Tickets', Componente: Tickets },
  { id: 'pagos', nombre: 'Pagos', Componente: Pagos },
  { id: 'resultado', nombre: 'Final', Componente: Resultado },
] as const;

type IdSeccion = (typeof SECCIONES)[number]['id'];

export interface AccionQuitar {
  /** Ej: "Borrar salida" o "Quitar de mi lista". */
  titulo: string;
  explicacion: string;
  boton: string;
  onConfirmar: () => void;
}

export function VistaSalida({
  salida,
  actualizar,
  onVolver,
  quitar,
  accionesCabecera,
  barraEstado,
}: {
  salida: Salida;
  actualizar: (c: (s: Salida) => Salida) => void;
  onVolver: () => void;
  quitar: AccionQuitar;
  accionesCabecera?: ReactNode;
  barraEstado?: ReactNode;
}) {
  const [seccion, setSeccion] = useState<IdSeccion>(salida.participantes.length ? 'gastos' : 'participantes');
  const [confirmar, setConfirmar] = useState(false);
  const cerrarConfirmar = () => setConfirmar(false);
  const bloqueada = salida.estado === 'finalizada';
  const actual = SECCIONES.find((s) => s.id === seccion)!;
  const sinPrecio = salida.gastos.filter((g) => g.precioUnitario === null).length;

  return (
    <div className="app">
      <div className="barra-superior">
        <header className="cabecera">
          <button className="btn-icono" onClick={onVolver} aria-label="Volver">
            <ArrowLeft size={22} />
          </button>
          <div className="cabecera-texto">
            <h1>{salida.nombre}</h1>
            <span>
              {salida.fecha.split('-').reverse().join('/')}
              {bloqueada && ' · finalizada'}
            </span>
          </div>
          {accionesCabecera}
          <button className="btn-icono" aria-label={quitar.titulo} title={quitar.titulo} onClick={() => setConfirmar(true)}>
            <Trash2 size={21} />
          </button>
        </header>
        <nav className="pestanas" aria-label="Secciones">
          {SECCIONES.map((s) => (
            <button
              key={s.id}
              className={s.id === seccion ? 'activa' : ''}
              aria-current={s.id === seccion ? 'page' : undefined}
              onClick={() => {
                setSeccion(s.id);
                window.scrollTo(0, 0);
              }}
            >
              {s.nombre}
              {s.id === 'gastos' && sinPrecio > 0 && <span className="punto" aria-label="hay gastos sin precio" />}
            </button>
          ))}
        </nav>
      </div>
      {confirmar && (
        <Hoja
          titulo={quitar.titulo}
          onCerrar={cerrarConfirmar}
          acciones={
            <>
              <button className="btn btn-secundario principal" onClick={cerrarConfirmar}>
                Cancelar
              </button>
              <button className="btn btn-peligro principal" onClick={quitar.onConfirmar}>
                {quitar.boton}
              </button>
            </>
          }
        >
          <p className="nota">{quitar.explicacion}</p>
        </Hoja>
      )}
      {barraEstado}
      <main>
        {bloqueada && seccion !== 'resultado' && <p className="aviso">La salida está finalizada. Reabrila desde "Final" para editar.</p>}
        <actual.Componente salida={salida} actualizar={actualizar} bloqueada={bloqueada} />
      </main>
    </div>
  );
}

export function salidaVacia(id: string, nombre: string): Salida {
  return {
    id,
    nombre,
    fecha: new Date().toLocaleDateString('sv-SE'),
    estado: 'abierta',
    participantes: [],
    tickets: [],
    gastos: [],
    descuentos: [],
    pagos: [],
  };
}

export function fechaCorta(fecha: string) {
  return fecha.split('-').reverse().join('/');
}
