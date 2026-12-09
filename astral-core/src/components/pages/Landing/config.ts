import type { NavCardProps } from "../../ui/NavCard"

export type LandingNavItem = Pick<
  NavCardProps,
  "title" | "description" | "color" | "href" | "icon"
>

export const LANDING_NAV: LandingNavItem[] = [
  {
    title: "Character Manager",
    description: "Create, edit, and sync your characters",
    color: "#c0392b",
    href: "/characters",
  },
  {
    title: "Creation Studio",
    description: "Design custom modules, perks, and skills",
    color: "#d4a017",
    href: "/studio",
  },
  {
    title: "Catalogs",
    description: "Browse all Astral Core content",
    color: "#2c6e91",
    href: "/catalogs",
  },
  {
    title: "Rules",
    description: "Read the rulebook and reference guide",
    color: "#b34180",
    href: "/rules",
  },
]