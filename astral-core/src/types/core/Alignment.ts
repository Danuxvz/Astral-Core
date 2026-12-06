export type AlignmentId = string

export interface Alignable {
	alignments: AlignmentId[]
}


export const ALIGNMENT_POSITIONS: Record<AlignmentId, number> = {
	abbyssal: -1,
    neutral: 0,

}