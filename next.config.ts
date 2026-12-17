import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Las fotos de los proyectos están en Vercel Blob. Se habilita ese dominio
    // para que next/image las sirva achicadas: subidas desde el celular pesan
    // hasta 3 MB cada una, y en la lista de proyectos se mostraban así enteras.
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
    // Next 16 pide la lista explícita de calidades permitidas.
    qualities: [75],
  },
  experimental: {
    serverActions: {
      // Next.js limita el body de las Server Actions a 1MB por defecto.
      // Los archivos adjuntos (trámites municipales, comprobantes, planos, pedidos)
      // suelen superar eso (fotos de celular, PDFs escaneados), lo que provoca
      // que el request sea rechazado y el navegador muestre un error genérico
      // de carga de página. Lo subimos a 4mb, quedando por debajo del límite
      // duro de ~4.5MB que impone la plataforma de Vercel para funciones serverless.
      bodySizeLimit: "4mb",
    },
    staleTimes: {
      // Cuánto se reusa una pantalla ya visitada al volver a ella con el menú.
      // Por defecto es 0: cada toque volvía a consultar todo, y en el celular
      // ir y volver entre dos menús era esperar dos veces. Con 30 segundos el
      // ida y vuelta es instantáneo. No deja datos viejos después de guardar:
      // las Server Actions llaman a revalidatePath, que vacía esta caché; solo
      // un cambio hecho por otra persona puede tardar hasta 30 s en verse.
      dynamic: 30,
    },
  },
};

export default nextConfig;
