import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Salida } from '@divisor/logica';
import { api, ErrorApi, type Guardada } from './api';

type Cambio = (s: Salida) => Salida;

export type EstadoCarga = 'cargando' | 'listo' | 'no-existe' | 'error';
export type EstadoSync = 'guardado' | 'guardando' | 'sin-conexion';

const ESPERA_GUARDADO = 400; // ms después del último cambio
const INTERVALO_SONDEO = 4000; // ms entre chequeos de cambios de otros
const REINTENTO = 5000; // ms si no hay conexión

/**
 * Sincroniza una salida con la API.
 * - Los cambios se aplican al instante en pantalla y se guardan con un pequeño retraso.
 * - Control optimista por versión: si otra persona guardó antes (409), se toma su versión
 *   y se vuelven a aplicar encima los cambios propios pendientes.
 * - Mientras no haya cambios propios pendientes, se consulta cada pocos segundos si hay novedades.
 */
export function useSalidaRemota(token: string) {
  const base = useRef<Guardada | null>(null); // última versión confirmada por el servidor
  const local = useRef<Salida | null>(null); // lo que se ve: base + cambios pendientes
  const pendientes = useRef<Cambio[]>([]);
  const enVuelo = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const montado = useRef(true);

  const [, render] = useReducer((x: number) => x + 1, 0);
  const [carga, setCarga] = useState<EstadoCarga>('cargando');
  const [sync, setSync] = useState<EstadoSync>('guardado');
  const [aviso, setAviso] = useState<string | null>(null);

  const guardar = useCallback(async function guardarAhora(): Promise<void> {
    if (enVuelo.current || !pendientes.current.length || !base.current || !local.current) return;
    enVuelo.current = true;
    setSync('guardando');
    const enviados = pendientes.current.length;

    try {
      const r = await api.guardar(token, base.current.version, local.current);
      if (r.tipo === 'ok') {
        base.current = r.guardada;
        pendientes.current = pendientes.current.slice(enviados);
        if (!pendientes.current.length) local.current = r.guardada.salida;
      } else {
        // Otra persona guardó antes: se rebasan los cambios propios sobre su versión.
        base.current = r.actual;
        local.current = pendientes.current.reduce((s, f) => f(s), r.actual.salida);
        setAviso('Alguien más estaba editando esta salida: se combinaron sus cambios con los tuyos.');
      }
      setSync('guardado');
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 0) {
        setSync('sin-conexion');
        timer.current = setTimeout(() => void guardarAhora(), REINTENTO);
      } else {
        // El servidor rechazó el cambio (datos inválidos, no se puede finalizar…): se descarta.
        const detalle = e instanceof ErrorApi && e.detalles.length ? ` (${e.detalles[0]})` : '';
        setAviso(`No se pudo guardar el último cambio: ${(e as Error).message}${detalle}. Se volvió a lo guardado.`);
        pendientes.current = [];
        local.current = base.current?.salida ?? local.current;
        setSync('guardado');
      }
    } finally {
      enVuelo.current = false;
      if (montado.current) render();
    }
    if (pendientes.current.length && montado.current) void guardarAhora();
  }, [token]);

  const actualizar = useCallback(
    (cambio: Cambio) => {
      if (!local.current) return;
      local.current = cambio(local.current);
      pendientes.current.push(cambio);
      render();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void guardar(), ESPERA_GUARDADO);
    },
    [guardar],
  );

  // Carga inicial
  useEffect(() => {
    montado.current = true;
    base.current = null;
    local.current = null;
    pendientes.current = [];
    setCarga('cargando');
    api
      .obtener(token)
      .then((g) => {
        if (!montado.current) return;
        base.current = g;
        local.current = g.salida;
        setCarga('listo');
      })
      .catch((e) => {
        if (!montado.current) return;
        setCarga(e instanceof ErrorApi && e.estado === 404 ? 'no-existe' : 'error');
      });
    return () => {
      montado.current = false;
      clearTimeout(timer.current);
    };
  }, [token]);

  // Novedades de otros
  useEffect(() => {
    if (carga !== 'listo') return;
    const sondear = async () => {
      if (document.visibilityState !== 'visible' || enVuelo.current || pendientes.current.length || !base.current) return;
      try {
        const g = await api.obtener(token);
        if (!montado.current || enVuelo.current || pendientes.current.length || !base.current) return;
        if (g.version > base.current.version) {
          base.current = g;
          local.current = g.salida;
          render();
        }
        setSync((s) => (s === 'sin-conexion' ? 'guardado' : s));
      } catch {
        /* se reintenta en el próximo intervalo */
      }
    };
    const id = setInterval(sondear, INTERVALO_SONDEO);
    document.addEventListener('visibilitychange', sondear);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', sondear);
    };
  }, [carga, token]);

  // Avisar si se cierra con cambios sin guardar
  useEffect(() => {
    const antes = (e: BeforeUnloadEvent) => {
      if (pendientes.current.length) e.preventDefault();
    };
    window.addEventListener('beforeunload', antes);
    return () => window.removeEventListener('beforeunload', antes);
  }, []);

  return {
    carga,
    sync,
    salida: local.current,
    actualizar,
    aviso,
    cerrarAviso: () => setAviso(null),
  };
}
