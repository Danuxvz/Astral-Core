import type { CatalogBrowserConfig, Item } from "../../../../types/Types"
import ItemItemCard from "./ItemItemCard"
import ItemDetail from "./ItemDetail"
import { fetchItems } from "../../../../services/ItemService"

function alphabetical(a: Item, b: Item): number {
  return a.name.localeCompare(b.name)
}

export const itemsConfig: CatalogBrowserConfig<Item> = {
  collection: "items",
  title: "Items",
  subtitle: "Browse published items in Astral Core.",
  load: fetchItems,
  getId: (item) => item.id,
  searchMatch: (item, query) => {
    const passive = (item.passive_effects_data ?? [])
      .map((effect) => `${effect.title} ${effect.description}`)
      .join(" ")
    const skills = (item.skills ?? []).map((skill) => skill.name).join(" ")
    const modules = (item.modules ?? []).map((module) => module.name).join(" ")
    return [item.name, item.description, passive, skills, modules]
      .some((value) => value.toLowerCase().includes(query))
  },
  filters: [],
  sortModes: [
    { key: "alpha", label: "abc", sort: alphabetical },
  ],
  ItemCard: ItemItemCard,
  DetailView: ItemDetail,
}
