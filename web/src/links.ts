import { useCallback, useEffect, useState } from 'react';

/** Salidas compartidas que este navegador conoce (el token es la llave de acceso). */
export interface LinkGuardado {
  token: string;
  nombre: string;
  fecha: string;
  vistoEn: string;
}

const CLAVE = 'divisor-gastos:links:v1';

function leer(): LinkGuardado[] {
  try {
    const crudo = localStorage.getItem(CLAVE);
    return crudo ? (JSON.parse(crudo) as LinkGuardado[]) : [];
  } catch {
    return [];
  }
}

export function useLinks() {
  const [links, setLinks] = useState<LinkGuardado[]>(leer);

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(links));
    } catch {
      /* sin almacenamiento: la lista vive solo en memoria */
    }
  }, [links]);

  /** Agrega o actualiza (nombre, fecha) y lo marca como visto ahora. */
  const recordar = useCallback((token: string, nombre: string, fecha: string) => {
    setLinks((ls) => {
      const resto = ls.filter((l) => l.token !== token);
      const previo = ls.find((l) => l.token === token);
      if (previo && previo.nombre === nombre && previo.fecha === fecha) return ls;
      return [{ token, nombre, fecha, vistoEn: new Date().toISOString() }, ...resto];
    });
  }, []);

  const olvidar = useCallback((token: string) => setLinks((ls) => ls.filter((l) => l.token !== token)), []);

  return { links, recordar, olvidar };
}

export function urlCompartir(token: string): string {
  const u = new URL(window.location.href);
  u.search = `?s=${token}`;
  u.hash = '';
  return u.toString();
}

export function tokenDeLaUrl(): string | null {
  const t = new URLSearchParams(window.location.search).get('s');
  return t && /^[A-Za-z0-9_-]{32}$/.test(t) ? t : null;
}
