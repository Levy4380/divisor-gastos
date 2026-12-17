import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Copy, Share2, X } from 'lucide-react';
import { salidaEjemplo, type Salida } from '@divisor/logica';
import { nuevoId, useSalidas } from './almacen';
import { api } from './api';
import { FormNuevaSalida } from './AppLocal';
import { BotonActivarBot } from './componentes/ActivarBot';
import { Hoja, Vacio } from './componentes/comunes';
import { VistaSalida, fechaCorta, salidaVacia } from './componentes/VistaSalida';
import { tokenDeLaUrl, urlCompartir, useLinks } from './links';
import { useSalidaRemota } from './useSalidaRemota';

/** Modo con backend: cada salida vive en la API y se comparte con un link secreto (?s=TOKEN). */
export default function AppRemoto() {
  const [token, setToken] = useState<string | null>(tokenDeLaUrl);
  const linksApi = useLinks();

  useEffect(() => {
    const alVolver = () => setToken(tokenDeLaUrl());
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  const abrir = (t: string) => {
    history.pushState(null, '', `?s=${t}`);
    setToken(t);
    window.scrollTo(0, 0);
  };
  const volver = () => {
    history.pushState(null, '', window.location.pathname);
    setToken(null);
  };

  return token ? (
    <SalidaCompartida key={token} token={token} onVolver={volver} linksApi={linksApi} />
  ) : (
    <ListaRemota onAbrir={abrir} linksApi={linksApi} />
  );
}

type LinksApi = ReturnType<typeof useLinks>;

function ListaRemota({ onAbrir, linksApi }: { onAbrir: (t: string) => void; linksApi: LinksApi }) {
  const { links, recordar } = linksApi;
  const locales = useSalidas();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const crear = async (s: Salida) => {
    setOcupado(true);
    setError(null);
    try {
      const c = await api.crear(s);
      recordar(c.token, c.salida.nombre, c.salida.fecha);
      onAbrir(c.token);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const subirLocales = async () => {
    setOcupado(true);
    setError(null);
    let fallidas = 0;
    for (const s of locales.salidas) {
      try {
        const c = await api.crear(s);
        recordar(c.token, c.salida.nombre, c.salida.fecha);
        locales.borrar(s.id);
      } catch {
        fallidas++;
      }
    }
    if (fallidas) setError(`No se pudieron subir ${fallidas} salida${fallidas === 1 ? '' : 's'}.`);
    setOcupado(false);
  };

  return (
    <div className="app">
      <header className="cabecera cabecera-inicio">
        <h1>Divisor de gastos</h1>
        <BotonActivarBot />
      </header>
      <main>
        <FormNuevaSalida ocupado={ocupado} onCrear={(nombre) => crear(salidaVacia(nuevoId(), nombre))} />
        {error && <p className="caja error">{error}</p>}

        {locales.salidas.length > 0 && (
          <div className="caja advertencia">
            <p className="nota">
              Hay {locales.salidas.length} salida{locales.salidas.length === 1 ? '' : 's'} guardada
              {locales.salidas.length === 1 ? '' : 's'} solo en este navegador. Subilas para tener un link y compartirlas.
            </p>
            <button className="btn btn-bloque" style={{ marginTop: 10 }} disabled={ocupado} onClick={subirLocales}>
              Subir y compartir
            </button>
          </div>
        )}

        {links.length === 0 && <Vacio>Creá una salida o abrí un link que te hayan pasado.</Vacio>}
        <ul className="lista">
          {links.map((l) => (
            <li key={l.token} className="item item-clic" onClick={() => onAbrir(l.token)}>
              <div className="item-cuerpo">
                <span className="item-titulo">{l.nombre}</span>
                <span className="item-sub">{fechaCorta(l.fecha)}</span>
              </div>
              <span className="item-fin" style={{ color: 'var(--suave)' }}>
                <ChevronRight size={20} aria-hidden="true" />
              </span>
            </li>
          ))}
        </ul>

        {!links.some((l) => l.nombre === 'Patagonia Puerto Madero') && (
          <button className="btn-link centrado" disabled={ocupado} onClick={() => crear({ ...salidaEjemplo(), id: nuevoId() })}>
            Cargar ejemplo: Patagonia 15/12
          </button>
        )}
      </main>
    </div>
  );
}

function SalidaCompartida({ token, onVolver, linksApi }: { token: string; onVolver: () => void; linksApi: LinksApi }) {
  const { carga, sync, salida, actualizar, aviso, cerrarAviso } = useSalidaRemota(token);
  const [compartir, setCompartir] = useState(false);
  const { recordar, olvidar } = linksApi;

  // Mantener actualizado el nombre en "mis salidas" (y agregarla si se abrió desde un link).
  useEffect(() => {
    if (salida) recordar(token, salida.nombre, salida.fecha);
  }, [token, salida?.nombre, salida?.fecha, recordar]); // eslint-disable-line react-hooks/exhaustive-deps

  if (carga !== 'listo' || !salida) {
    return (
      <div className="app">
        <header className="cabecera">
          <button className="btn-icono" onClick={onVolver} aria-label="Volver">
            <ArrowLeft size={22} />
          </button>
          <h1>Divisor de gastos</h1>
        </header>
        <main>
          {carga === 'cargando' && <Vacio>Cargando salida…</Vacio>}
          {carga === 'no-existe' && <Vacio>Este link no existe. Revisá que esté completo.</Vacio>}
          {carga === 'error' && <Vacio>No se pudo conectar con el servidor. Probá de nuevo en un rato.</Vacio>}
        </main>
      </div>
    );
  }

  const textoSync = { guardado: 'Guardado', guardando: 'Guardando…', 'sin-conexion': 'Sin conexión, reintentando…' }[sync];

  return (
    <>
      <VistaSalida
        salida={salida}
        actualizar={actualizar}
        onVolver={onVolver}
        quitar={{
          titulo: 'Quitar de mi lista',
          explicacion: 'La salida sigue existiendo para quien tenga el link. Solo deja de aparecer en tu lista.',
          boton: 'Quitar',
          onConfirmar: () => {
            olvidar(token);
            onVolver();
          },
        }}
        accionesCabecera={
          <>
            <BotonActivarBot />
            <button className="btn-icono" onClick={() => setCompartir(true)} aria-label="Compartir" title="Compartir">
              <Share2 size={21} />
            </button>
          </>
        }
        barraEstado={
          <>
            <div className={`barra-sync ${sync}`}>{textoSync}</div>
            {aviso && (
              <div className="aviso aviso-flotante">
                <span>{aviso}</span>
                <button className="btn-icono" style={{ width: 32, height: 32, color: 'inherit' }} onClick={cerrarAviso} aria-label="Cerrar aviso">
                  <X size={18} />
                </button>
              </div>
            )}
          </>
        }
      />
      {compartir && <HojaCompartir token={token} onCerrar={() => setCompartir(false)} />}
    </>
  );
}

function HojaCompartir({ token, onCerrar }: { token: string; onCerrar: () => void }) {
  const url = urlCompartir(token);
  const [copiado, setCopiado] = useState(false);
  return (
    <Hoja
      titulo="Compartir salida"
      onCerrar={onCerrar}
      acciones={
        <button
          className="btn principal"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopiado(true);
            } catch {
              setCopiado(false);
            }
          }}
        >
          {copiado ? <Check size={19} /> : <Copy size={19} />}
          {copiado ? 'Copiado' : 'Copiar link'}
        </button>
      }
    >
      <p className="nota">Cualquiera con este link puede ver y editar la salida. Pasalo solo al grupo.</p>
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Link de la salida" />
    </Hoja>
  );
}
