// Turns a project's versions into a tree the page can draw. The data may be
// incomplete or inconsistent (no parent links yet, repeated version numbers),
// so this repairs it first: every parent has a lower version number than its
// child, which rules out cycles, and every version ends up under one root.
import type { Skill, SkillNotes, StemDto } from '@exquisite-chorus/shared'
import { SKILLS } from '@exquisite-chorus/shared/vocabulary'
import type { VersionNode } from './types.ts'

export interface VersionTree {
  /** The original (lowest version), or null when there are no versions. */
  root: VersionNode | null
  /** Every version, oldest number first. */
  nodes: VersionNode[]
  get(version: number): VersionNode | undefined
  /** The version this one was built on; null for the root. */
  parentOf(version: number): number | null
  /** Versions built directly on this one, lowest number first. */
  children(version: number): VersionNode[]
}

const time = (node: VersionNode) => Date.parse(node.createdAt) || 0

export function buildTree(versions: VersionNode[]): VersionTree {
  // One node per version number; the earliest upload wins a repeat.
  const byVersion = new Map<number, VersionNode>()
  for (const node of versions) {
    const seen = byVersion.get(node.version)
    if (!seen || time(node) < time(seen)) byVersion.set(node.version, node)
  }
  const nodes = [...byVersion.values()].sort((a, b) => a.version - b.version)
  const root = nodes[0] ?? null

  const parent = new Map<number, number | null>()
  const kids = new Map<number, VersionNode[]>()
  for (const node of nodes) {
    kids.set(node.version, [])
    if (node === root) {
      parent.set(node.version, null)
      continue
    }
    const stated = node.parentVersion
    const below = node.version - 1
    const p =
      stated != null && stated < node.version && byVersion.has(stated)
        ? stated
        : byVersion.has(below)
          ? below
          : root!.version
    parent.set(node.version, p)
    kids.get(p)!.push(node)
  }

  return {
    root,
    nodes,
    get: (version) => byVersion.get(version),
    parentOf: (version) => parent.get(version) ?? null,
    children: (version) => kids.get(version) ?? [],
  }
}

/** The version the page opens on: the newest approved one, else the original. */
export function defaultVersion(tree: VersionTree): number | null {
  let best: VersionNode | null = null
  for (const node of tree.nodes) {
    if (!node.approved) continue
    if (!best || time(node) > time(best) || (time(node) === time(best) && node.version > best.version)) best = node
  }
  return best?.version ?? tree.root?.version ?? null
}

/** From a version down to the original, e.g. [7, 3, 2, 1]. */
export function lineage(tree: VersionTree, version: number): number[] {
  const out: number[] = []
  for (let v: number | null = tree.get(version) ? version : null; v !== null; v = tree.parentOf(v)) out.push(v)
  return out
}

/** For every version, how many versions are built on it, directly or further up. */
export function descendantCounts(tree: VersionTree): Map<number, number> {
  const counts = new Map<number, number>()
  const count = (version: number): number => {
    const n = tree.children(version).reduce((sum, child) => sum + 1 + count(child.version), 0)
    counts.set(version, n)
    return n
  }
  if (tree.root) count(tree.root.version)
  return counts
}

/** A part already in a version's mix; `own` when this version added it. */
export interface MixPart {
  skill: Skill
  own: boolean
}

/**
 * What is in a version's mix. A stems version lists what the stems it plays
 * carry, then the work on its edits and finished mix, so a stem it left out
 * is gone and the original lists its parts. A version made before stems
 * lists every part added along its line, oldest first, each once; the
 * original's own parts are not itemised there, so it lists none.
 */
export function versionElements(tree: VersionTree, version: number): MixPart[] {
  const node = tree.get(version)
  if (node?.stems) return stemElements(node, node.stems)
  const line = lineage(tree, version).reverse().slice(1)
  const own = new Set(tree.get(version)?.skillsAdded ?? [])
  const seen = new Set<Skill>()
  for (const v of line) for (const skill of tree.get(v)!.skillsAdded ?? []) seen.add(skill)
  return [...seen].map((skill) => ({ skill, own: own.has(skill) }))
}

/**
 * Each stem's parts and the work on its edits, then the finished mix's work,
 * then what the version added (a MIDI or Lyrics part has no stem).
 */
function stemElements(node: VersionNode, stems: readonly StemDto[]): MixPart[] {
  const own = new Set(node.skillsAdded ?? [])
  const seen = new Set<Skill>()
  for (const stem of stems) {
    for (const label of stem.labels) seen.add(label)
    for (const edit of stem.edits) for (const tag of edit.tags) seen.add(tag)
  }
  for (const tag of node.finishedMix?.tags ?? []) seen.add(tag)
  for (const skill of own) seen.add(skill)
  return [...seen].map((skill) => ({ skill, own: own.has(skill) }))
}

/**
 * Everything any version still needs, in vocabulary order, each Other entry
 * described by the whole list of the lowest-numbered version that describes it.
 */
export function allNeeds(versions: readonly VersionNode[]): { needs: Skill[]; needNotes: SkillNotes } {
  const ascending = [...versions].sort((a, b) => a.version - b.version)
  const needs = SKILLS.filter((skill) => ascending.some((v) => v.needs?.includes(skill)))
  const needNotes: SkillNotes = {}
  for (const v of ascending) {
    for (const [entry, notes] of Object.entries(v.needNotes ?? {}) as [Skill, readonly string[]][]) {
      if (needs.includes(entry)) needNotes[entry] ??= notes
    }
  }
  return { needs, needNotes }
}
