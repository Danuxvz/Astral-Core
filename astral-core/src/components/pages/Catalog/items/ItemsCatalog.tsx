import { useMemo, useState } from "react"
import type { Item, ItemType } from "../../../../types/Types"
import CatalogBrowserPage from "../CatalogBrowserPage"
import { fetchItems } from "../../../../services/ItemService"
import { itemsConfig } from "./itemsConfig"
import "../../../styles/ItemsCatalog.scss"

const ITEM_TYPES: { value: ItemType; label: string }[] = [
  { value: "equipment", label: "Equipment" },
  { value: "consumable", label: "Consumable" },
  { value: "component", label: "Components" },
]

export default function ItemsCatalog() {
  const [activeTab, setActiveTab] = useState<ItemType>("equipment")

  const config = useMemo(() => ({
    ...itemsConfig,
    collection: `items-${activeTab}`,
    title: ITEM_TYPES.find((type) => type.value === activeTab)?.label ?? "Items",
    subtitle: `Browse published ${activeTab} items in Astral Core.`,
    load: async (): Promise<Item[]> =>
      (await fetchItems()).filter((item) => item.item_type === activeTab),
  }), [activeTab])

  const toolbar = (
    <div className="item-category-tabs" role="tablist" aria-label="Item category">
      {ITEM_TYPES.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.value}
          className={activeTab === tab.value ? "is-active" : ""}
          onClick={() => setActiveTab(tab.value)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )

  return (
    <CatalogBrowserPage<Item>
      key={activeTab}
      config={config}
      toolbar={toolbar}
    />
  )
}
