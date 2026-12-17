import {
  CalendarDays,
  LayoutDashboard,
  Building2,
  Truck,
  ClipboardList,
  ListChecks,
  NotebookPen,
  Warehouse,
  Users,
} from "lucide-react";

export const NAV_ITEMS = [
  { href: "/dashboard", label: "Inicio", icon: LayoutDashboard, key: "dashboard" },
  { href: "/proyectos", label: "Proyectos", icon: Building2, key: "proyectos" },
  // Sin `key`: las tareas las ve cualquier usuario logueado, no dependen de
  // los permisos por sección.
  { href: "/tareas", label: "Tareas", icon: ListChecks },
  // Sin `key` también: cualquiera del equipo puede salir de una obra con algo
  // para anotar.
  { href: "/minutas", label: "Minutas", icon: NotebookPen },
  // Sin `key` por lo mismo: la agenda es de todo el equipo.
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
  { href: "/pedidos", label: "Pedidos y entregas", icon: ClipboardList, key: "pedidos" },
  { href: "/proveedores", label: "Proveedores y materiales", icon: Truck, key: "proveedores" },
  { href: "/inventario", label: "Inventario", icon: Warehouse, key: "inventario" },
  { href: "/usuarios", label: "Usuarios", icon: Users, adminOnly: true },
];
