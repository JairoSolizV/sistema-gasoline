import { useEffect, useRef, useState } from 'react';
import { tokenStore } from '../api/client';
import { hoyLocalISO } from '../lib/fechas';

// Impresión en las hojas que tiene el taller (docs/PLAN_DIDACTICO_REPORTES.md §3):
// oficio y medio oficio, vertical u horizontal. Se elige el tamaño, se pone el
// @page de ese tamaño solo mientras dura la impresión y, en medio oficio, la
// página se achica para que entre igual.
//
// La misma hoja se puede bajar en PDF (docs/PLAN_PDF.md): en vez de abrir la
// ventana de impresión, se manda la página al servidor, que la imprime con
// Chromium y devuelve el archivo. Sale idéntica a lo que saldría en papel.

export const TAMANOS = [
  { clave: 'oficio-v', etiqueta: 'Oficio vertical', ancho: '21.5cm', alto: '33cm', zoom: 1 },
  { clave: 'oficio-h', etiqueta: 'Oficio horizontal', ancho: '33cm', alto: '21.5cm', zoom: 1 },
  { clave: 'medio-v', etiqueta: 'Medio oficio vertical', ancho: '16.5cm', alto: '21.5cm', zoom: 0.72 },
  { clave: 'medio-h', etiqueta: 'Medio oficio horizontal', ancho: '21.5cm', alto: '16.5cm', zoom: 0.8 },
] as const;
export type Tamano = (typeof TAMANOS)[number]['clave'];
type Destino = 'papel' | 'pdf';

const CLAVE_GUARDADA = 'taller_tamano_impresion';
const CLAVE_DESTINO = 'taller_destino_impresion';

// a dónde va la próxima impresión: lo fija el botón justo antes de imprimir, así
// las hojas propias (surtido, requerimiento) que llaman a imprimir() también
// pueden salir en PDF sin cambiar nada
let destino: Destino = 'papel';
let nombreArchivo: string | undefined;

/** Imprime la página en el tamaño elegido (o la baja en PDF si se eligió PDF). */
export function imprimir(clave: Tamano) {
  const t = TAMANOS.find((x) => x.clave === clave)!;
  const estilo = document.createElement('style');
  // va al final del documento: gana sobre el @page de index.css y de HojaOficio
  estilo.textContent = `@page { size: ${t.ancho} ${t.alto}; margin: 1cm; }
@media print { body { zoom: ${t.zoom}; } }`;
  document.body.appendChild(estilo);
  guardar(CLAVE_GUARDADA, clave);
  const limpiar = () => {
    estilo.remove();
    window.removeEventListener('afterprint', limpiar);
  };
  window.addEventListener('afterprint', limpiar);

  // páginas que tienen que salir en una sola hoja (ficha de costo): el servidor
  // achica el PDF hasta que entre, y en papel se imprime ese mismo PDF
  const unaHoja = document.querySelector('[data-una-hoja]') != null;
  if (destino === 'pdf' || unaHoja) {
    // se copia la página ya armada (con la hoja propia montada, si la hay) y
    // se avisa "terminó la impresión" para que cada pantalla vuelva a lo suyo
    const html = htmlDeLaPagina();
    const archivo = nombreDelArchivo(nombreArchivo);
    const aPapel = destino === 'papel';
    destino = 'papel';
    window.dispatchEvent(new Event('afterprint'));
    if (aPapel) void imprimirPdf(html, unaHoja);
    else void bajarPdf(html, archivo, unaHoja);
    return;
  }
  window.print();
}

function guardar(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // sin almacenamiento: no se recuerda, no pasa nada
  }
}
function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function ultimoTamano(): Tamano {
  const v = leer(CLAVE_GUARDADA);
  return TAMANOS.some((t) => t.clave === v) ? (v as Tamano) : 'oficio-v';
}
const ultimoDestino = (): Destino => (leer(CLAVE_DESTINO) === 'pdf' ? 'pdf' : 'papel');

/** La página como HTML, con lo escrito en sus campos (cloneNode no lo copia). */
function htmlDeLaPagina(): string {
  const copia = document.documentElement.cloneNode(true) as HTMLElement;
  const originales = document.querySelectorAll('input, select, textarea');
  const copias = copia.querySelectorAll('input, select, textarea');
  originales.forEach((el, i) => {
    const c = copias[i];
    if (!c) return;
    if (el instanceof HTMLInputElement) {
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.checked) c.setAttribute('checked', '');
        else c.removeAttribute('checked');
      } else if (el.type !== 'password' && el.type !== 'file') {
        c.setAttribute('value', el.value);
      }
    } else if (el instanceof HTMLTextAreaElement) {
      c.textContent = el.value;
    } else if (el instanceof HTMLSelectElement) {
      c.querySelectorAll('option').forEach((o, k) => {
        if (k === el.selectedIndex) o.setAttribute('selected', '');
        else o.removeAttribute('selected');
      });
    }
  });
  copia.querySelectorAll('script, link[rel="modulepreload"], link[rel="preconnect"]').forEach((e) => e.remove());
  return `<!doctype html>${copia.outerHTML}`;
}

/** Texto de un título sin sus etiquetas (ej. "v1", "Abierto"); si no tiene, todo. */
function textoPropio(el: Element | null): string | undefined {
  if (!el) return undefined;
  const propio = [...el.childNodes]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join(' ')
    .trim();
  return propio || el.textContent || undefined;
}

/** "Liquidación 2026-11-27.pdf": el nombre que se pase, el que declare la página
 *  (data-pdf-nombre), su título o la sección del menú; y la fecha. */
function nombreDelArchivo(nombre?: string): string {
  const titulo = (
    nombre ??
    document.querySelector('[data-pdf-nombre]')?.getAttribute('data-pdf-nombre') ??
    textoPropio(document.querySelector('main h1')) ??
    document.querySelector('aside a[aria-current="page"]')?.textContent ??
    'Hoja'
  )
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${titulo || 'Hoja'} ${hoyLocalISO()}.pdf`;
}

/** Cartelito abajo a la derecha mientras se arma el PDF. */
function aviso(texto: string, error = false): () => void {
  const el = document.createElement('div');
  el.textContent = texto;
  el.setAttribute('role', 'status');
  el.className = `fixed right-4 bottom-4 z-50 max-w-sm rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg print:hidden ${
    error ? 'bg-error' : 'bg-tinta'
  }`;
  document.body.appendChild(el);
  const quitar = () => el.remove();
  if (error) setTimeout(quitar, 6000);
  return quitar;
}

/** Pide el PDF al servidor. */
async function pedirPdf(html: string, unaHoja: boolean): Promise<Blob> {
  const token = tokenStore.get();
  const res = await fetch('/api/v1/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ html, unaHoja }),
  });
  if (!res.ok) {
    const cuerpo = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(cuerpo?.error?.message ?? `HTTP ${res.status}`);
  }
  return res.blob();
}

let marcoImpresion: HTMLIFrameElement | null = null;

/** Imprime en papel el PDF del servidor (ya achicado a una hoja), desde un
 *  marco invisible. Si el navegador no puede (ej. algunos celulares), imprime
 *  la página como siempre. */
async function imprimirPdf(html: string, unaHoja: boolean) {
  const quitar = aviso('Preparando la hoja…');
  try {
    const url = URL.createObjectURL(await pedirPdf(html, unaHoja));
    marcoImpresion?.remove();
    const marco = document.createElement('iframe');
    marcoImpresion = marco;
    marco.setAttribute('aria-hidden', 'true');
    marco.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;';
    marco.onload = () => {
      quitar();
      setTimeout(() => {
        try {
          marco.contentWindow?.focus();
          marco.contentWindow?.print();
        } catch {
          window.print();
        }
      }, 300);
    };
    marco.src = url;
    document.body.appendChild(marco);
  } catch (e) {
    quitar();
    aviso(`No se pudo preparar la hoja (${e instanceof Error ? e.message : 'error'}): se imprime la página.`, true);
    window.print();
  }
}

async function bajarPdf(html: string, archivo: string, unaHoja: boolean) {
  const quitar = aviso('Generando el PDF…');
  try {
    const url = URL.createObjectURL(await pedirPdf(html, unaHoja));
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    quitar();
  } catch (e) {
    quitar();
    aviso(`No se pudo generar el PDF: ${e instanceof Error ? e.message : 'error'}`, true);
  }
}

/** Botón "Imprimir" con la lista de tamaños (recuerda el último usado) y la
 *  opción de bajarlo en PDF. Con `alElegir`, en vez de imprimir la página
 *  entera llama a esa función (ej. para montar una hoja propia antes de
 *  imprimir); esa función termina llamando a imprimir(). `archivo` = nombre del
 *  PDF (sin la fecha); si no, el título de la página. `tamanos` = solo esos
 *  tamaños de hoja (ej. el resumen de costo, solo medio oficio vertical). */
export function BotonImprimir({
  texto = 'Imprimir',
  className = '',
  alElegir,
  archivo,
  tamanos,
}: {
  texto?: string;
  className?: string;
  alElegir?: (clave: Tamano) => void;
  archivo?: string;
  tamanos?: Tamano[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [aDonde, setADonde] = useState<Destino>(ultimoDestino);
  const caja = useRef<HTMLDivElement>(null);
  const ultimo = ultimoTamano();
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', cerrar);
    return () => document.removeEventListener('mousedown', cerrar);
  }, [abierto]);

  const elegirDestino = (d: Destino) => {
    setADonde(d);
    guardar(CLAVE_DESTINO, d);
  };

  return (
    <div ref={caja} className={`relative inline-block print:hidden ${className}`}>
      <button
        onClick={() => setAbierto(!abierto)}
        className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50"
      >
        🖨 {texto} · PDF ▾
      </button>
      {abierto && (
        <div className="absolute right-0 z-30 mt-1 w-72 overflow-hidden rounded-lg border border-gray-200 bg-white text-sm shadow-lg">
          <div className="grid grid-cols-2 gap-1 border-b border-gray-100 p-1.5">
            {(
              [
                ['papel', '🖨 Imprimir'],
                ['pdf', '⬇ Descargar PDF'],
              ] as const
            ).map(([d, etiqueta]) => (
              <button
                key={d}
                onClick={() => elegirDestino(d)}
                className={`rounded-md px-2 py-1.5 text-xs font-semibold ${
                  aDonde === d ? 'bg-acento text-white' : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {etiqueta}
              </button>
            ))}
          </div>
          <div className="border-b border-gray-100 px-3 py-1.5 text-[11px] text-gray-500">
            {aDonde === 'pdf' ? '¿En qué tamaño de hoja va el PDF?' : '¿En qué hoja?'}
          </div>
          {TAMANOS.filter((t) => !tamanos || tamanos.includes(t.clave)).map((t) => (
            <button
              key={t.clave}
              onClick={() => {
                setAbierto(false);
                // deja cerrar el menú antes de imprimir (y que no salga en la hoja)
                setTimeout(() => {
                  destino = aDonde;
                  nombreArchivo = archivo;
                  try {
                    if (alElegir) alElegir(t.clave);
                    else imprimir(t.clave);
                  } finally {
                    destino = 'papel';
                  }
                }, 50);
              }}
              className={`flex w-full items-center justify-between px-3 py-2 text-left hover:bg-blue-50 ${t.clave === ultimo ? 'font-semibold' : ''}`}
            >
              {t.etiqueta}
              <span className="text-[11px] text-gray-400">
                {t.ancho} × {t.alto}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
