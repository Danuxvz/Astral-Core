import { useParams, Link } from "react-router-dom"
import "../../../styles/Catalog.scss"

const LABELS: Record<string, string> = {
  constellations: "Rueda de Constelaciones",
  modules: "Modules",
  skills: "Skills",
  perks: "Perks",
  items: "Items",
  jobs: "Jobs",
  characters: "Characters",
}

export default function CatalogPlaceholder() {
  const { category } = useParams<{ category: string }>()
  const title = (category && LABELS[category]) || category || "Catalog"

  return (
    <main className="catalog-placeholder">
      <Link to="/catalogs" className="catalog-placeholder-back">
        ← Back to Catalogs
      </Link>
      <h1>{title}</h1>
      <p>This page is under construction.</p>
    </main>
  )
}