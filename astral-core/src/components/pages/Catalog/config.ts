import type { NavCardProps } from "../../ui/NavCard"

export type CatalogNavItem = Pick<
  NavCardProps,
  "title" | "description" | "color" | "href" | "icon"
>

/** The one hero card at the top. */
export const CATALOG_FEATURED: CatalogNavItem = {
  title: "Rueda de Constelaciones",
  description:
    "Cada Modulo, Astral Core, y Stat tree alineados por constelacion.",
  color: "#d4a017",
  href: "/catalogs/constellations",
}

export const CATALOG_NAV: CatalogNavItem[] = [
  {
    title: "Modules",
    description: "Todos los módulos por nivel, tipo y efecto",
    color: "#2c6e91",
    href: "/catalogs/modules",
  },
  {
    title: "Skills",
    description: "Habilidades con costo y fuente",
    color: "#c0392b",
    href: "/catalogs/skills",
  },
  {
    title: "Perks",
    description: "Los perks y las restrictiones",
    color: "#7aa2f7",
    href: "/catalogs/perks",
  },
  {
    title: "Items",
    description: "Equipamiento, consumibles y componentes",
    color: "#b34180",
    href: "/catalogs/items",
  },
  {
    title: "Jobs",
    description: "Trabajos y sus efectos",
    color: "#16a34a",
    href: "/catalogs/jobs",
  },
  {
    title: "Characters",
    description: "Personajes públicos de la comunidad",
    color: "#f97316",
    href: "/catalogs/characters",
  },
]