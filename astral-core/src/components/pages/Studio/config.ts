import type { CreatorNavItem } from "../../../types/Types"

/** Keep the same three-card first row and four-card second row as the other Studio sections. */
export const CREATOR_NAV: CreatorNavItem[] = [
  {
    type: "module",
    title: "Modules",
    description: "",
    color: "#2c6e91",
    href: "/studio/module",
  },
  {
    type: "skill",
    title: "Skills",
    description: "",
    color: "#c0392b",
    href: "/studio/skill",
  },
  {
    type: "perk",
    title: "Perks",
    description: "",
    color: "#7aa2f7",
    href: "/studio/perk",
  },
  {
    type: "item",
    title: "Items",
    description: "",
    color: "#b34180",
    href: "/studio/item",
  },
  {
    type: "job",
    title: "Jobs",
    description: "",
    color: "#16a34a",
    href: "/studio/job",
  },
  {
    type: "tag",
    title: "Tags",
    description: "",
    color: "#d4a017",
    href: "/studio/tag",
  },
  {
    type: "npc",
    title: "NPC Studio",
    description: "",
    color: "#9364b8",
    href: "/studio/npc",
  },
]
