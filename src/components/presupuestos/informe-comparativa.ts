/**
 * La comparativa de presupuestos para llevar a una reunión: impresa (PDF) o en
 * Excel. Las dos salen de la misma tabla de textos y números que arma `tabla`,
 * que a su vez parte de la comparativa que se está viendo en pantalla.
 */

import { formatCantidad } from "@/lib/computos";
import {
  agregarEncabezado,
  BLANCO,
  BORDE,
  BORDE_CIERRE,
  descargarLibro,
  fondo,
  FUENTE,
  GRIS,
  OSCURO,
  TINTA,
  traerLogo,
} from "@/lib/excel-estudio";
import {
  agruparPorSeccion,
  formatMasCaro,
  hayDiferencias,
  masCaro,
  tituloPedido,
  totalMasCaro,
  type Comparativa,
  type PedidoPresupuestoOpcion,
} from "@/lib/presupuestos-proveedor";
import { formatFecha, formatMontoMoneda } from "@/lib/utils";

/** El mismo rojo de los porcentajes en la hoja impresa. */
const ROJO = { argb: "FFB42318" };

type Celda = {
  valor: number | string;
  mejor?: boolean;
  /** Cuánto más caro es que el mejor, como fracción. */
  masCaro?: number | null;
};
type FilaTabla =
  | { clase: "seccion"; nombre: string }
  | {
      clase: "item" | "extras" | "total" | "dato";
      nombre: string;
      modelo?: string | null;
      cantidad?: number | null;
      unidad?: string;
      celdas: Celda[];
    };

function tabla(pedido: PedidoPresupuestoOpcion, c: Comparativa): FilaTabla[] {
  const filas: FilaTabla[] = [];
  for (const grupo of agruparPorSeccion(pedido.items)) {
    if (grupo.seccion) filas.push({ clase: "seccion", nombre: grupo.seccion });
    for (const item of grupo.items) {
      filas.push({
        clase: "item",
        nombre: item.nombre,
        modelo: item.modelo,
        cantidad: item.cantidad,
        unidad: item.unidad,
        celdas: c.columnas.map((col) => {
          const valor = col.unitarios[item.id];
          if (valor === undefined) {
            return { valor: col.presupuesto.totalCerrado !== null ? "—" : "no cotizó" };
          }
          return {
            valor,
            mejor: valor === c.mejorUnitario[item.id],
            masCaro: masCaro(valor, c.mejorUnitario[item.id]),
          };
        }),
      });
    }
  }
  if (c.columnas.some((x) => x.extras > 0)) {
    filas.push({
      clase: "extras",
      nombre: "Adicionales",
      celdas: c.columnas.map((x) => ({ valor: x.extras > 0 ? x.extras : "—" })),
    });
  }
  filas.push({
    clase: "total",
    nombre: `Total ${c.conIva ? "con IVA" : "sin IVA"}`,
    celdas: c.columnas.map((x) => ({
      valor: x.total,
      mejor: x.faltan === 0 && x.total === c.mejorTotal,
      masCaro: totalMasCaro(x, c.mejorTotal),
    })),
  });
  const dato = (nombre: string, leer: (x: Comparativa["columnas"][number]) => string | null) => {
    const valores = c.columnas.map(leer);
    if (valores.some(Boolean)) {
      filas.push({ clase: "dato", nombre, celdas: valores.map((v) => ({ valor: v ?? "—" })) });
    }
  };
  // Un total al que le faltan ítems no se puede leer sin este renglón al lado.
  dato("Ítems sin cotizar", (x) => (x.faltan > 0 ? `faltan ${x.faltan}` : null));
  dato("Forma de pago", (x) => x.presupuesto.formaPago);
  dato("Plazo", (x) => x.presupuesto.plazo);
  dato("Válido hasta", (x) =>
    x.presupuesto.validoHasta ? formatFecha(x.presupuesto.validoHasta) : null
  );
  dato("Cotizado en dólares a", (x) =>
    x.presupuesto.moneda !== c.moneda
      ? formatMontoMoneda(x.presupuesto.tipoCambio ?? 0, "ARS")
      : null
  );
  return filas;
}

const subtitulo = (pedido: PedidoPresupuestoOpcion, c: Comparativa) =>
  `Comparativa de presupuestos — ${tituloPedido(pedido)} — precios unitarios ${
    c.conIva ? "con IVA" : "sin IVA"
  }, en ${c.moneda === "USD" ? "dólares" : "pesos"}`;

const ACLARACION = "El porcentaje es cuánto más caro es que el mejor precio, que está en verde.";

const nombreColumna = (pedido: PedidoPresupuestoOpcion, col: Comparativa["columnas"][number]) =>
  col.presupuesto.proveedorNombre +
  (col.presupuesto.id === pedido.elegidoId ? " (elegido)" : "");

export async function armarExcelComparativa(
  proyectoNombre: string,
  pedido: PedidoPresupuestoOpcion,
  c: Comparativa,
  logo: ArrayBuffer | null
) {
  const { default: ExcelJS } = await import("exceljs");
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet("Comparativa", {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  // El porcentaje va en su propia columna, al lado de cada precio: así los dos
  // siguen siendo números con los que se puede hacer cuentas.
  const conPorcentaje = hayDiferencias(c);
  const porProveedor = conPorcentaje ? 2 : 1;
  const columnas = 3 + c.columnas.length * porProveedor;
  hoja.columns = [
    { width: 44 },
    { width: 12 },
    { width: 11 },
    ...c.columnas.flatMap(() => (conPorcentaje ? [{ width: 22 }, { width: 11 }] : [{ width: 24 }])),
  ];
  agregarEncabezado(libro, hoja, logo, columnas, [
    proyectoNombre,
    subtitulo(pedido, c),
    `Generado el ${new Date().toLocaleDateString("es-AR")}${conPorcentaje ? `. ${ACLARACION}` : ""}`,
  ]);
  hoja.addRow([]);

  const titulos = hoja.addRow([
    "Ítem",
    "Cantidad",
    "Unidad",
    ...c.columnas.flatMap((x) => [
      nombreColumna(pedido, x),
      ...(conPorcentaje ? ["% más caro"] : []),
    ]),
  ]);
  titulos.height = 32;
  titulos.eachCell((celda, n) => {
    celda.fill = fondo({ argb: "FFEBEBEB" });
    celda.border = BORDE;
    const esProveedor = n > 3 && (n - 4) % porProveedor === 0;
    celda.font = { name: FUENTE, size: 9, bold: true, color: esProveedor ? TINTA : GRIS };
    celda.alignment = {
      vertical: "middle",
      horizontal: n === 1 || n === 3 ? "left" : "right",
      wrapText: true,
      indent: 1,
    };
  });

  const filasDato = new Set<number>();
  for (const f of tabla(pedido, c)) {
    if (f.clase === "seccion") {
      const banda = hoja.addRow([f.nombre.toUpperCase()]);
      banda.height = 19;
      hoja.mergeCells(banda.number, 1, banda.number, columnas);
      const celda = banda.getCell(1);
      celda.fill = fondo(OSCURO);
      celda.font = { name: FUENTE, size: 9, bold: true, color: BLANCO };
      celda.alignment = { vertical: "middle", indent: 1 };
      continue;
    }
    const fila = hoja.addRow([
      f.modelo ? `${f.nombre} (${f.modelo})` : f.nombre,
      f.clase === "item" ? (f.cantidad ?? "—") : null,
      f.unidad ?? null,
      ...f.celdas.flatMap((x) => [x.valor, ...(conPorcentaje ? [x.masCaro ?? null] : [])]),
    ]);
    if (f.clase === "dato") filasDato.add(fila.number);
    const largo = Math.max(
      Math.ceil(String(fila.getCell(1).value).length / 40),
      ...f.celdas.map((x) => (typeof x.valor === "string" ? Math.ceil(x.valor.length / 21) : 1))
    );
    fila.height = 6 + 14 * largo;
    for (let n = 1; n <= columnas; n++) {
      const celda = fila.getCell(n);
      const dato = n > 3 ? f.celdas[Math.floor((n - 4) / porProveedor)] : undefined;
      const esPorcentaje = conPorcentaje && n > 3 && (n - 4) % 2 === 1;
      const numero = typeof celda.value === "number";
      celda.border = f.clase === "total" ? BORDE_CIERRE : BORDE;
      if (dato?.mejor) celda.fill = fondo({ argb: "FFDFF2E3" });
      else if (f.clase === "total") celda.fill = fondo({ argb: "FFF0F0F0" });
      celda.font = {
        name: FUENTE,
        size: f.clase === "dato" ? 9 : 10,
        bold: f.clase === "total" || !!dato?.mejor,
        color: esPorcentaje ? ROJO : f.clase === "dato" || (dato && !numero) ? GRIS : TINTA,
      };
      celda.alignment = {
        vertical: "middle",
        horizontal: n === 1 || n === 3 ? "left" : "right",
        wrapText: true,
        indent: 1,
      };
      if (numero) {
        celda.numFmt = esPorcentaje
          ? "+0.0%"
          : n === 2 && Number.isInteger(celda.value) ? "#,##0" : "#,##0.00";
      }
    }
  }
  if (conPorcentaje) {
    // Las filas de texto (forma de pago, plazo) usan también el lugar del
    // porcentaje, que ahí no tiene nada que decir.
    hoja.eachRow((fila) => {
      if (!filasDato.has(fila.number)) return;
      c.columnas.forEach((_, i) => hoja.mergeCells(fila.number, 4 + i * 2, fila.number, 5 + i * 2));
    });
  }
  return libro.xlsx.writeBuffer();
}

export async function descargarExcelComparativa(
  proyectoNombre: string,
  pedido: PedidoPresupuestoOpcion,
  c: Comparativa
) {
  descargarLibro(
    await armarExcelComparativa(proyectoNombre, pedido, c, await traerLogo()),
    `Comparativa ${tituloPedido(pedido)} - ${proyectoNombre}`
  );
}

function esc(texto: string) {
  return texto.replace(
    /[&<>"]/g,
    (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[x] as string
  );
}

export function htmlComparativa(
  proyectoNombre: string,
  pedido: PedidoPresupuestoOpcion,
  c: Comparativa,
  origen: string
) {
  const cuerpo = tabla(pedido, c)
    .map((f) => {
      if (f.clase === "seccion") {
        return `<tr class="seccion"><td colspan="${2 + c.columnas.length}">${esc(f.nombre)}</td></tr>`;
      }
      const cantidad =
        f.clase === "item"
          ? `${f.cantidad == null ? "—" : formatCantidad(f.cantidad)} ${esc(f.unidad ?? "")}`
          : "";
      const celdas = f.celdas
        .map(
          (x) =>
            `<td class="num${x.mejor ? " mejor" : ""}">${
              typeof x.valor === "number"
                ? esc(formatMontoMoneda(x.valor, c.moneda))
                : `<span class="gris">${esc(x.valor)}</span>`
            }${x.masCaro ? `<div class="mas">${esc(formatMasCaro(x.masCaro))}</div>` : ""}</td>`
        )
        .join("");
      return `<tr class="${f.clase}"><td>${esc(f.nombre)}${
        f.modelo ? `<div class="gris">${esc(f.modelo)}</div>` : ""
      }</td><td class="num">${cantidad}</td>${celdas}</tr>`;
    })
    .join("");

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8" />
<title>Comparativa ${esc(tituloPedido(pedido))} - ${esc(proyectoNombre)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 11px/1.4 system-ui, "Segoe UI", sans-serif; color: #1f1f1f;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: A4 landscape; margin: 12mm; }
  @media screen { body { padding: 12mm; } }
  header { display: flex; align-items: center; gap: 16px; border-bottom: 3px solid #2b2b2b;
    padding-bottom: 10px; margin-bottom: 14px; }
  header img { width: 54px; }
  h1 { font-size: 17px; margin: 0; }
  header p { margin: 2px 0 0; font-size: 10px; color: #6f6f6f; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #d9d9d9; padding: 5px 8px; text-align: left; vertical-align: top; }
  tr { break-inside: avoid; }
  th { background: #ebebeb; font-size: 10px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .gris { color: #6f6f6f; font-size: 9.5px; }
  .mas { color: #b42318; font-size: 9.5px; font-weight: 400; }
  .mejor { background: #dff2e3; font-weight: 600; }
  .seccion td { background: #2b2b2b; color: #fff; font-size: 10px; font-weight: 600;
    text-transform: uppercase; }
  .total td { border-top: 2px solid #2b2b2b; font-weight: 600; }
  .total td:not(.mejor) { background: #f0f0f0; }
  .dato td { font-size: 10px; color: #6f6f6f; }
</style></head><body>
<header><img id="logo" src="${origen}/logo-jes.png" alt="JES &amp; arqs" />
<div><h1>${esc(proyectoNombre)}</h1><p>${esc(subtitulo(pedido, c))}</p>
<p>Generado el ${new Date().toLocaleDateString("es-AR")}${
    hayDiferencias(c) ? `. ${ACLARACION}` : ""
  }</p></div></header>
<table><thead><tr><th>Ítem</th><th class="num">Cantidad</th>${c.columnas
    .map((x) => `<th class="num">${esc(nombreColumna(pedido, x))}</th>`)
    .join("")}</tr></thead><tbody>${cuerpo}</tbody></table>
<script>
  (function () {
    var logo = document.getElementById("logo"), hecho = false;
    function imprimir() {
      if (hecho) return;
      hecho = true;
      setTimeout(function () { window.focus(); window.print(); }, 120);
    }
    if (logo.complete) imprimir(); else { logo.onload = imprimir; logo.onerror = imprimir; }
    setTimeout(imprimir, 2500);
  })();
</script></body></html>`;
}

export function abrirInformeComparativa(
  proyectoNombre: string,
  pedido: PedidoPresupuestoOpcion,
  c: Comparativa
) {
  const ventana = window.open("", "_blank");
  if (!ventana) {
    window.alert(
      "El navegador bloqueó la ventana. Permití las ventanas emergentes para este sitio y volvé a intentar."
    );
    return;
  }
  ventana.document.write(htmlComparativa(proyectoNombre, pedido, c, window.location.origin));
  ventana.document.close();
}
