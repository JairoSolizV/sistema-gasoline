// PDF de cualquier hoja imprimible (docs/PLAN_PDF.md). El panel manda la página
// tal como está (con los valores de sus campos y el tamaño de hoja elegido) y
// acá la "imprime" un Chromium sin ventana: sale lo mismo que en papel, con el
// texto como texto (se puede buscar y copiar), no como foto.
//
// Seguridad: el HTML lo arma el panel, pero igual se trata como ajeno. Sin
// JavaScript, y solo se dejan pasar los pedidos al propio panel (los estilos de
// /assets) y los data: (fotos del catálogo). Nada sale a internet ni a otra
// máquina de la red; las letras IBM Plex las da el propio panel (/assets).
import puppeteer, { type Browser } from 'puppeteer-core';

const CHROMIUM = process.env.CHROMIUM_PATH ?? '/usr/bin/chromium';
/** Desde dónde se cargan los estilos del panel (el servicio "client" del compose). */
const BASE = (process.env.PDF_BASE_URL ?? 'http://client/').replace(/\/?$/, '/');

let navegador: Promise<Browser> | null = null;

/** Un solo Chromium para todos los pedidos; si se cae, se vuelve a abrir. */
function abrir(): Promise<Browser> {
  if (!navegador) {
    navegador = puppeteer
      .launch({
        executablePath: CHROMIUM,
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
      })
      .then((b) => {
        b.on('disconnected', () => {
          navegador = null;
        });
        return b;
      })
      .catch((e: unknown) => {
        navegador = null;
        throw e;
      });
  }
  return navegador;
}

/** Saca los <base> y <script> que traiga y apunta las rutas relativas al panel.
 *  También saca el `crossorigin` de los <link>: la página cargada así no tiene
 *  origen propio y nginx no manda permisos CORS, así que el estilo no cargaría. */
export function prepararHtml(html: string): string {
  const limpio = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<link\b[^>]*>/gi, (l) => l.replace(/\scrossorigin(=("[^"]*"|'[^']*'|[^\s>]*))?/gi, ''));
  const base = `<base href="${BASE}">`;
  return /<head[^>]*>/i.test(limpio) ? limpio.replace(/<head[^>]*>/i, (h) => h + base) : base + limpio;
}

export const permitidoCargar = (url: string) => url.startsWith(BASE) || url.startsWith('data:');

/** Páginas de un PDF de Chromium (cuenta los objetos /Type /Page). */
export function contarPaginas(pdf: Uint8Array): number {
  return (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

/** Escalas que se prueban para que una hoja entre en una sola página: de a 5 %,
 *  hasta la mitad (más chico ya no se lee). */
export const ESCALAS_UNA_HOJA = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5];

/** `unaHoja`: si no entra en una página, se achica (como la "Escala" de la
 *  ventana de impresión) hasta que entre; si ni a la mitad entra, queda así. */
export async function generarPdf(html: string, { unaHoja = false } = {}): Promise<Uint8Array> {
  const b = await abrir();
  const pagina = await b.newPage();
  try {
    await pagina.setJavaScriptEnabled(false);
    await pagina.setRequestInterception(true);
    pagina.on('request', (r) => {
      if (permitidoCargar(r.url())) void r.continue();
      else void r.abort();
    });
    // primero se abre el panel: así la hoja tiene su mismo origen y el navegador
    // le deja usar las letras de /assets (las letras siempre se piden con CORS)
    await pagina.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15_000 });
    await pagina.setContent(prepararHtml(html), { waitUntil: 'load', timeout: 30_000 });
    // las letras se piden recién al dibujar: esperar a que no quede nada cargando
    await pagina.waitForNetworkIdle({ idleTime: 250, timeout: 10_000 }).catch(() => undefined);
    // el tamaño de hoja lo pone el @page de la página (el que eligió el usuario)
    const imprimir = (scale: number) =>
      pagina.pdf({ printBackground: true, preferCSSPageSize: true, scale, timeout: 60_000 });
    let pdf = await imprimir(1);
    if (!unaHoja) return pdf;
    for (const escala of ESCALAS_UNA_HOJA.slice(1)) {
      if (contarPaginas(pdf) <= 1) break;
      pdf = await imprimir(escala);
    }
    return pdf;
  } finally {
    await pagina.close().catch(() => undefined);
  }
}
