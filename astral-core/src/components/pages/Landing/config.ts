import type { NavCardProps } from "../../ui/NavCard"

export type LandingNavItem = Pick<
  NavCardProps,
  "title" | "description" | "color" | "href" | "icon"
>

export const LANDING_NAV: LandingNavItem[] = [
  {
    title: "Character Manager",
    description: "",
    color: "#c0392b",
    href: "/characters",
  },
  {
    title: "Catalogs",
    description: "",
    color: "#2c6e91",
    href: "/catalogs",
  },
    {
    title: "Creator Studio",
    description: "",  
    color: "#d4a017",
    href: "/studio",
  },
  {
    title: "Rules",
    description: "",
    color: "#b34180",
    href: "/rules",
  },
]