import type { BaseContent } from "../Types";

export interface Catalog extends BaseContent {
    modules: string[]
    perks: string[]
}