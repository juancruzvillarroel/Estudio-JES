/**
 * La estética del estudio para los Excel que salen del sistema: los mismos
 * colores, bordes y encabezado con logo que las hojas impresas. La usan el
 * pedido de presupuesto y la comparativa.
 */

import type { Borders, Buffer as BufferExcel, Fill, Workbook, Worksheet } from "exceljs";

export const TINTA = { argb: "FF1F1F1F" };
export const GRIS = { argb: "FF6F6F6F" };
export const LINEA = { argb: "FFD9D9D9" };
export const OSCURO = { argb: "FF2B2B2B" };
export const BLANCO = { argb: "FFFFFFFF" };

/** En píxeles, respetando la proporción de logo-jes.png (177×156). */
const LOGO_EXT = { width: 54, height: 48 };

export const FUENTE = "Segoe UI";

export const fondo = (color: { argb: string }): Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: color,
});
export const BORDE: Partial<Borders> = {
  top: { style: "thin", color: LINEA },
  left: { style: "thin", color: LINEA },
  bottom: { style: "thin", color: LINEA },
  right: { style: "thin", color: LINEA },
};
export const BORDE_CIERRE: Partial<Borders> = {
  ...BORDE,
  top: { style: "medium", color: OSCURO },
};

/** El logo, o null si no se pudo bajar: el archivo sale igual, sin logo. */
export async function traerLogo() {
  try {
    const respuesta = await fetch("/logo-jes.png");
    return respuesta.ok ? await respuesta.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** Las primeras filas: el logo, el título en grande y los renglones grises. */
export function agregarEncabezado(
  libro: Workbook,
  hoja: Worksheet,
  logo: ArrayBuffer | null,
  columnas: number,
  textos: string[]
) {
  textos.forEach((texto, i) => {
    const fila = hoja.addRow([texto]);
    fila.height = i === 0 ? 26 : 17;
    hoja.mergeCells(fila.number, 1, fila.number, columnas);
    const celda = fila.getCell(1);
    celda.font =
      i === 0
        ? { name: FUENTE, size: 16, bold: true, color: TINTA }
        : { name: FUENTE, size: 9, color: GRIS };
    // La sangría deja a la izquierda el lugar del logo.
    celda.alignment = { vertical: "middle", indent: logo ? 8 : 0 };
  });
  for (let c = 1; c <= columnas; c++) {
    hoja.getCell(textos.length, c).border = { bottom: { style: "thick", color: OSCURO } };
  }
  if (logo) {
    const id = libro.addImage({ buffer: logo, extension: "png" });
    hoja.addImage(id, { tl: { col: 0.05, row: 0.1 }, ext: LOGO_EXT });
  }
}

export function descargarLibro(contenido: BufferExcel, nombre: string) {
  const url = URL.createObjectURL(
    new Blob([contenido], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
  );
  const enlace = document.createElement("a");
  enlace.href = url;
  // Windows no acepta estos caracteres en el nombre de un archivo.
  enlace.download = `${nombre.replace(/[\\/:*?"<>|]+/g, "-").trim()}.xlsx`;
  enlace.click();
  // Un respiro antes de soltarla: algunos navegadores todavía la están leyendo.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
