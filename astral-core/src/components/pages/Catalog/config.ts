import type { NavCardProps } from "../../ui/NavCard"

export type CatalogNavItem = Pick<
  NavCardProps,
  "title" | "description" | "color" | "href" | "icon"
>

/** The one hero card at the top. */
export const CATALOG_FEATURED: CatalogNavItem = {
  title: "Rueda de Constelaciones",
  description:
    "Explore the complete constellation wheel — every module, skill, and perk charted in one place.",
  color: "#d4a017",
  href: "/catalogs/constellations",
}

/** Everything else. Add a new object here to add a new catalog subpage. */
export const CATALOG_NAV: CatalogNavItem[] = [
  {
    title: "Modules",
    description: "Browse all modules by tier, type, and effect",
    color: "#2c6e91",
    href: "/catalogs/modules",
  },
  {
    title: "Skills",
    description: "Search skills by slots, cost, and source",
    color: "#c0392b",
    href: "/catalogs/skills",
  },
  {
    title: "Perks",
    description: "Explore perks and restrictions",
    color: "#7aa2f7",
    href: "/catalogs/perks",
  },
  {
    title: "Items",
    description: "Equipment and components",
    color: "#b34180",
    href: "/catalogs/items",
  },
  {
    title: "Jobs",
    description: "Jobs and their effects",
    color: "#16a34a",
    href: "/catalogs/jobs",
  },
  {
    title: "Characters",
    description: "Public characters from the community",
    color: "#f97316",
    href: "/catalogs/characters",
  },
]