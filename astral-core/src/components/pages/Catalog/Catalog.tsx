import NavCard from "../../ui/NavCard"
import NavGrid from "../../ui/NavGrid"
import { CATALOG_FEATURED, CATALOG_NAV } from "./config"
import "../../styles/Catalog.scss"

export default function CatalogPage() {
  return (
    <main className="catalog-page">
      <header className="catalog-header">
        <h1 className="catalog-title">Catalogs</h1>
        <p className="catalog-subtitle">
          Browse the full Astral Core content library.
        </p>
      </header>

      <section className="catalog-featured">
        <NavCard {...CATALOG_FEATURED} variant="featured" />
      </section>

      <section className="catalog-grid-section">
        <NavGrid columns={3} maxWidth={1000}>
          {CATALOG_NAV.map((item) => (
            <NavCard key={item.title} {...item} />
          ))}
        </NavGrid>
      </section>
    </main>
  )
}