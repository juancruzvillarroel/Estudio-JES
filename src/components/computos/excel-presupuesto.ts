/**
 * El mismo pedido de presupuesto que informe-presupuesto.ts, en Excel: para el
 * proveedor que prefiere cotizar en la planilla y devolverla.
 *
 * Los renglones salen de la misma función que la hoja impresa y la estética la
 * copia: logo, banda oscura por sección, encabezados grises. Lo que cambia es
 * que acá el total de cada renglón y el general son fórmulas: el proveedor
 * completa el precio unitario y la planilla hace la cuenta.
 *
 * Usa exceljs y no xlsx, como el resto de las exportaciones, porque la versión
 * gratuita de xlsx no escribe estilos ni imágenes.
 */

import type { Cell } from "exceljs";

import {
  renglonesDeSeccion,
  totalPuertas,
  type DatosInformePresupuesto,
} from "@/components/computos/informe-presupuesto";
import { esSeccionPuertas, TIPO_COMPUTO_LABEL } from "@/lib/computos";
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

/** Hasta dos decimales, igual que `formatCantidad` en la hoja impresa. */
const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const FORMATO_PRECIO = "#,##0.00";
const COLUMNAS = ["Ítem", "Cantidad", "Unidad", "Precio unitario", "Total"];

export async function armarExcelPresupuesto(
  datos: DatosInformePresupuesto,
  logo: ArrayBuffer | null
) {
  // La librería es pesada y sólo hace falta al tocar el botón.
  const { default: ExcelJS } = await import("exceljs");
  const libro = new ExcelJS.Workbook();
  // Que Excel calcule las fórmulas al abrir, sin depender de un valor guardado.
  libro.calcProperties.fullCalcOnLoad = true;

  const hoja = libro.addWorksheet("Presupuesto", {
    views: [{ showGridLines: false }],
    // A4 de pie y a lo ancho de una hoja, por si el proveedor la imprime.
    pageSetup: {
      paperSize: 9,
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
  });
  hoja.columns = [{ width: 48 }, { width: 13 }, { width: 13 }, { width: 18 }, { width: 18 }];

  const conItems = datos.secciones.filter((s) => s.items.length > 0);
  const cuantosItems = conItems.reduce((acc, s) => acc + s.items.length, 0);

  agregarEncabezado(libro, hoja, logo, COLUMNAS.length, [
    datos.proyectoNombre,
    `Pedido de presupuesto — ${datos.rubroNombre} · ${TIPO_COMPUTO_LABEL[datos.tipo]} — ${cuantosItems} ${
      cuantosItems === 1 ? "ítem" : "ítems"
    }`,
    `Generado el ${new Date().toLocaleDateString("es-AR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })}${
      datos.modificadoEl
        ? ` · Cómputo modificado el ${datos.modificadoEl.toLocaleDateString("es-AR")}`
        : ""
    }`,
  ]);

  const vestir = (celda: Cell, columna: number) => {
    celda.border = BORDE;
    celda.font = {
      name: FUENTE,
      size: columna === 3 ? 9 : 10,
      bold: columna === 2 || columna === 5,
      color: columna === 3 ? GRIS : TINTA,
    };
    celda.alignment = {
      vertical: "middle",
      horizontal: columna === 1 || columna === 3 ? "left" : "right",
      wrapText: columna === 1,
      indent: 1,
    };
    if (columna >= 4) celda.numFmt = FORMATO_PRECIO;
    // Los enteros van sin decimales: con un solo formato quedaría "7,".
    if (columna === 2 && typeof celda.value === "number") {
      celda.numFmt = Number.isInteger(celda.value) ? "#,##0" : FORMATO_PRECIO;
    }
  };
  const cerrar = (valores: (string | number | null)[]) => {
    const fila = hoja.addRow(valores);
    fila.height = 21;
    for (let c = 1; c <= COLUMNAS.length; c++) {
      const celda = fila.getCell(c);
      vestir(celda, c);
      celda.border = BORDE_CIERRE;
      celda.fill = fondo({ argb: "FFF0F0F0" });
    }
    fila.getCell(1).font = { name: FUENTE, size: 9, bold: true, color: GRIS };
    return fila;
  };

  for (const seccion of conItems) {
    hoja.addRow([]);
    const banda = hoja.addRow([seccion.nombre.toUpperCase()]);
    banda.height = 21;
    hoja.mergeCells(banda.number, 1, banda.number, COLUMNAS.length);
    banda.getCell(1).fill = fondo(OSCURO);
    banda.getCell(1).font = { name: FUENTE, size: 10, bold: true, color: BLANCO };
    banda.getCell(1).alignment = { vertical: "middle", indent: 1 };

    const titulos = hoja.addRow(COLUMNAS.map((c) => c.toUpperCase()));
    titulos.height = 18;
    titulos.eachCell((celda, c) => {
      vestir(celda, c);
      celda.fill = fondo({ argb: "FFEBEBEB" });
      celda.font = { name: FUENTE, size: 8, bold: true, color: GRIS };
    });

    for (const r of renglonesDeSeccion(seccion, datos.totales)) {
      const fila = hoja.addRow([
        r.nombre,
        r.cantidad === null ? "—" : redondear(r.cantidad),
        r.unidad,
      ]);
      const n = fila.number;
      for (let c = 1; c <= COLUMNAS.length; c++) vestir(fila.getCell(c), c);
      if (r.modelo) {
        // Debajo del nombre y en gris, como en la hoja impresa.
        fila.getCell(1).value = {
          richText: [
            { text: r.nombre, font: { name: FUENTE, size: 10, color: TINTA } },
            { text: `\n${r.modelo}`, font: { name: FUENTE, size: 8, color: GRIS } },
          ],
        };
      }
      // Excel no agranda solo las filas al abrir un archivo generado: se estima
      // cuántos renglones ocupa el texto en el ancho de la columna.
      const renglones =
        Math.ceil(r.nombre.length / 44) + (r.modelo ? Math.ceil(r.modelo.length / 56) : 0);
      fila.height = 6 + 14 * Math.max(1, renglones);
      // Vacío hasta que haya precio, y también si el ítem está sin medir ("—").
      fila.getCell(5).value = {
        formula: `IF(OR(D${n}="",NOT(ISNUMBER(B${n}))),"",B${n}*D${n})`,
        result: "",
      };
    }
    if (esSeccionPuertas(seccion)) {
      cerrar(["TOTAL PUERTAS", redondear(totalPuertas(seccion, datos.totales))]);
    }
  }

  hoja.addRow([]);
  const total = cerrar(["TOTAL GENERAL"]);
  // Los renglones sin precio devuelven texto vacío, que SUM ignora.
  total.getCell(5).value = { formula: `SUM(E1:E${total.number - 1})`, result: 0 };

  return libro.xlsx.writeBuffer();
}

export async function descargarExcelPresupuesto(datos: DatosInformePresupuesto) {
  descargarLibro(
    await armarExcelPresupuesto(datos, await traerLogo()),
    `Presupuesto ${datos.rubroNombre} ${TIPO_COMPUTO_LABEL[datos.tipo]} - ${datos.proyectoNombre}`
  );
}
