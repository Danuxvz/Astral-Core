import type { NavCardProps } from "../../ui/NavCard"

export type CatalogNavItem = Pick<
  NavCardProps,
  "title" | "description" | "color" | "href" | "icon"
>

/** The one hero card at the top. */
export const CATALOG_FEATURED: CatalogNavItem = {
  title: "Rueda de Constelaciones",
  description:
    "",
  color: "#d4a017",
  href: "/catalogs/constellations",
}

export const CATALOG_NAV: CatalogNavItem[] = [
  {
    title: "Modules",
    description: "",
    color: "#2c6e91",
    href: "/catalogs/modules",
  },
  {
    title: "Skills",
    description: "",
    color: "#c0392b",
    href: "/catalogs/skills",
  },
  {
    title: "Perks",
    description: "",
    color: "#7aa2f7",
    href: "/catalogs/perks",
  },
  {
    title: "Items",
    description: "",
    color: "#b34180",
    href: "/catalogs/items",
  },
  {
    title: "Jobs",
    description: "",
    color: "#16a34a",
    href: "/catalogs/jobs",
  },
  {
    title: "Characters",
    description: "",
    color: "#f97316",
    href: "/catalogs/characters",
  },
]