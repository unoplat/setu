/**
 * Each Project's accent on Home (Paper: C1b · Home — All projects): the
 * colour square in its chips, the project filter and Milestones due. Picked
 * from the Project's name so it stays the same on every visit and in every
 * list. Semantic tokens only, so both themes follow; destructive is left
 * out, as it means risk.
 */
const ACCENTS = [
  { fill: "bg-sidebar-primary" },
  { fill: "bg-success" },
  { fill: "bg-info" },
  { fill: "bg-warning" },
  { fill: "bg-chart-4" },
] as const

export type ProjectAccent = (typeof ACCENTS)[number]

export function projectAccent(project: string): ProjectAccent {
  let hash = 0
  for (const char of project) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return ACCENTS[Math.abs(hash) % ACCENTS.length]
}
