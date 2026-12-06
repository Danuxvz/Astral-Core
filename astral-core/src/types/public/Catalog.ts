import type { Alignable } from "../core/Alignment";
import type { BaseContent } from "../Types";

export interface Catalog extends BaseContent, Alignable {
    modules: string[]
    perks: string[]
}