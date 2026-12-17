"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ChevronDown, LogOut, Menu, X } from "lucide-react";
import { NAV_ITEMS } from "./nav-items";
import { Campanita } from "./campanita";
import { logout } from "@/actions/auth";
import { cn } from "@/lib/utils";

type ProyectoOpcion = { id: string; nombre: string };

/**
 * Menú del celular: una franja fina arriba con el logo, la campanita y el
 * botón de tres rayitas en la esquina; al tocarlo se abre un panel desde la
 * derecha con todas las secciones escritas con su nombre.
 *
 * Reemplaza a la barra fija de abajo, que tenía un ícono por sección sin
 * texto: con ocho secciones y la campanita quedaban todos apretados, no se
 * entendía cuál era cuál y además tapaba el final de cada pantalla. Con el
 * panel cada sección tiene su renglón con nombre, y entran también la lista de
 * obras y el "Cerrar sesión", que en el celular no estaban.
 *
 * Es un Dialog de base-ui para que bloquee el scroll de atrás, se cierre con el
 * fondo o con "atrás" del teclado y lleve el foco adentro.
 */
export function MobileNav({
  nombre,
  esAdmin,
  paginasPermitidas,
  proyectos,
  campanita,
}: {
  nombre: string;
  esAdmin: boolean;
  paginasPermitidas: string[];
  proyectos: ProyectoOpcion[];
  campanita: Omit<React.ComponentProps<typeof Campanita>, "variante">;
}) {
  const pathname = usePathname();
  const [abierto, setAbierto] = useState(false);
  const [proyectosAbierto, setProyectosAbierto] = useState(false);
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || esAdmin).filter(
    (item) => esAdmin || !item.key || paginasPermitidas.includes(item.key)
  );
  const cerrar = () => setAbierto(false);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-neutral-800 bg-black px-4 md:hidden">
        <Link href="/dashboard" aria-label="Ir al inicio">
          <Image src="/logo-jes.png" alt="JES & arqs" width={40} height={35} className="invert" />
        </Link>
        <div className="flex items-center gap-1">
          <Campanita {...campanita} variante="movil" />
          <button
            type="button"
            onClick={() => setAbierto(true)}
            aria-label="Abrir menú"
            className="flex h-10 w-10 items-center justify-center rounded-md text-white hover:bg-neutral-800"
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </header>

      <DialogPrimitive.Root open={abierto} onOpenChange={setAbierto}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 md:hidden" />
          <DialogPrimitive.Popup className="fixed inset-y-0 right-0 z-50 flex w-72 max-w-[85vw] flex-col bg-black text-white outline-none duration-200 data-open:animate-in data-open:slide-in-from-right data-closed:animate-out data-closed:slide-out-to-right md:hidden">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-neutral-800 px-4">
              <DialogPrimitive.Title className="text-sm font-semibold">Menú</DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Cerrar menú"
                className="flex h-10 w-10 items-center justify-center rounded-md text-neutral-300 hover:bg-neutral-800 hover:text-white"
              >
                <X className="h-6 w-6" />
              </DialogPrimitive.Close>
            </div>

            <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
              {items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(item.href + "/");
                const Icon = item.icon;
                const clases = cn(
                  "flex items-center gap-3 rounded-md px-3 py-3 text-base transition-colors",
                  active ? "bg-neutral-800 font-medium text-white" : "text-neutral-300 hover:bg-neutral-800"
                );

                // Proyectos lleva la lista de obras abajo, como en la barra
                // lateral de la computadora, para saltar directo a una sin
                // pasar por la lista. Arranca cerrada: con muchas obras
                // empujaría el resto del menú fuera de la pantalla.
                if (item.key === "proyectos") {
                  return (
                    <div key={item.href}>
                      <div className="flex items-center">
                        <Link href={item.href} onClick={cerrar} className={cn(clases, "flex-1")}>
                          <Icon className="h-5 w-5" />
                          {item.label}
                        </Link>
                        {proyectos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setProyectosAbierto(!proyectosAbierto)}
                            aria-label={proyectosAbierto ? "Ocultar obras" : "Ver obras"}
                            aria-expanded={proyectosAbierto}
                            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-neutral-300 hover:bg-neutral-800"
                          >
                            <ChevronDown
                              className={cn("h-5 w-5 transition-transform", proyectosAbierto && "rotate-180")}
                            />
                          </button>
                        )}
                      </div>
                      {proyectosAbierto && (
                        <div className="mt-1 mb-1 ml-5 flex flex-col gap-0.5 border-l border-neutral-800 pl-4">
                          {proyectos.map((p) => {
                            const proyectoActivo =
                              pathname === `/proyectos/${p.id}` || pathname.startsWith(`/proyectos/${p.id}/`);
                            return (
                              <Link
                                key={p.id}
                                href={`/proyectos/${p.id}`}
                                onClick={cerrar}
                                className={cn(
                                  "truncate rounded-md px-2 py-2 text-sm",
                                  proyectoActivo ? "font-medium text-white" : "text-neutral-400 hover:text-white"
                                )}
                              >
                                {p.nombre}
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <Link key={item.href} href={item.href} onClick={cerrar} className={clases}>
                    <Icon className="h-5 w-5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="shrink-0 border-t border-neutral-800 px-5 py-4">
              <p className="mb-3 truncate text-sm text-neutral-400">{nombre}</p>
              <form action={logout}>
                <button type="submit" className="flex items-center gap-2 text-base text-neutral-300 hover:text-white">
                  <LogOut className="h-5 w-5" />
                  Cerrar sesión
                </button>
              </form>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
