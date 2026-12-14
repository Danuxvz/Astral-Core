import { Link } from "react-router-dom"
import CatalogBrowserPage from "../../Catalog/CatalogBrowserPage"
import { catalogSkillsConfig } from "./skillsConfig"
import "../../../styles/SkillListPage.scss"

export default function SkillListPage() {
  return (
    <div className="skill-list-page">
      <Link to="/studio/skill" className="skill-list-create-btn">
        + Crear skill
      </Link>
      <CatalogBrowserPage config={catalogSkillsConfig} />
    </div>
  )
}