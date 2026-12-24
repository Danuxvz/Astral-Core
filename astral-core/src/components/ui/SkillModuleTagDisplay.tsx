import type { Module } from "../../types/Types"
import ModuleTagList, { getModuleTagEntries } from "./ModuleTagList"
import "../styles/SkillModuleTags.scss"

interface SkillModuleTagDisplayProps {
  modules: Array<Module | null | undefined>
}

export default function SkillModuleTagDisplay({ modules }: SkillModuleTagDisplayProps) {
  const seen = new Set<string>()
  const taggedModules = modules.filter((module): module is Module => {
    if (!module || seen.has(module.id) || getModuleTagEntries(module).length === 0) return false
    seen.add(module.id)
    return true
  })

  if (taggedModules.length === 0) return null

  return (
    <section className="skill-detail-module-tags">
      <h3 className="skill-detail-section-title">Etiquetas de módulos</h3>
      <div className="skill-detail-module-tag-groups">
        {taggedModules.map((module) => (
          <div key={module.id} className="skill-detail-module-tag-group">
            <span className="skill-detail-module-tag-source">{module.name}</span>
            <ModuleTagList module={module} className="skill-detail-module-tag-pills" />
          </div>
        ))}
      </div>
    </section>
  )
}
