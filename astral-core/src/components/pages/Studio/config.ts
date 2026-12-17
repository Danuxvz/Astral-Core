import type { CreatorNavItem } from "../../../types/Types"

export const CREATOR_NAV: CreatorNavItem[] = [
  {
    type: "module",
    title: "Modules",
    description: "Design new modules for skills.",
    color: "#2c6e91",
    href: "/studio/module",
  },
  {
    type: "skill",
    title: "Skills",
    description: "Craft custom skills from modules.",
    color: "#c0392b",
    href: "/studio/skill",
  },
  {
    type: "perk",
    title: "Perks",
    description: "Create perks and desventajas.",
    color: "#7aa2f7",
    href: "/studio/perk",
  },
  {
    type: "item",
    title: "Items",
    description: "Design weapons, armor, and tools.",
    color: "#b34180",
    href: "/studio/item",
  },
  {
    type: "job",
    title: "Jobs",
    description: "Define oficios and their bonuses.",
    color: "#16a34a",
    href: "/studio/job",
  },
  {
    type: "tag",
    title: "Tags",
    description: "Create new tag definitions.",
    color: "#d4a017",
    href: "/studio/tag",
  },
//   {
//     type: "astral_core",
//     title: "Astral Cores",
//     description: "Design custom astral cores.",
//     color: "#a855f7",
//     href: "/studio/astral_core",
//   },
]