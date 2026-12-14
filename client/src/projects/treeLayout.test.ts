import { describe, expect, it } from 'vitest'
import { DEMO_PROJECT } from './demoProject.ts'
import { HIT, layoutTree, leaderPath, type Point, type TreeLayout } from './treeLayout.ts'
import type { VersionNode } from './types.ts'
import { buildTree } from './versionTree.ts'

function v(version: number, parentVersion?: number): VersionNode {
  return {
    id: `c${version}`,
    projectId: 'p1',
    contributorId: 'u1',
    version,
    note: null,
    recordingId: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    parentVersion,
  }
}

describe('layoutTree', () => {
  it('puts a lone original at the bottom centre with no branches', () => {
    const layout = layoutTree(buildTree([v(1)]))
    const root = layout.pos.get(1)!
    expect(layout.edges).toEqual([])
    expect(root.x).toBeCloseTo(layout.width / 2)
    expect(root.y).toBeLessThan(layout.ground)
    expect(layout.ground).toBeLessThan(layout.height)
  })

  it('draws every child above its parent', () => {
    const tree = buildTree([v(1), v(2, 1), v(3, 2), v(4, 1), v(5, 4)])
    const layout = layoutTree(tree)
    for (const node of tree.nodes) {
      const p = tree.parentOf(node.version)
      if (p !== null) expect(layout.pos.get(node.version)!.y).toBeLessThan(layout.pos.get(p)!.y)
    }
  })

  it('keeps the largest branch in the middle', () => {
    // v2 holds 1 version, v3 holds 4, v4 holds 2.
    const tree = buildTree([v(1), v(2, 1), v(3, 1), v(4, 1), v(5, 3), v(6, 5), v(7, 6), v(8, 4)])
    const layout = layoutTree(tree)
    const xs = [2, 3, 4].map((n) => layout.pos.get(n)!.x).sort((a, b) => a - b)
    expect(layout.pos.get(3)!.x).toBe(xs[1])
  })

  it('centres a parent over its first and last child', () => {
    const tree = buildTree([v(1), v(2, 1), v(3, 1), v(4, 1)])
    const layout = layoutTree(tree)
    const xs = [2, 3, 4].map((n) => layout.pos.get(n)!.x)
    expect(layout.pos.get(1)!.x).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2)
  })

  it('makes a branch thicker the more is built on it', () => {
    const tree = buildTree([v(1), v(2, 1), v(3, 2), v(4, 3), v(5, 1)])
    const layout = layoutTree(tree)
    const into = (n: number) => layout.edges.find((e) => e.to === n)!
    expect(into(2).width).toBeGreaterThan(into(5).width)
    expect(layout.trunkWidth).toBeGreaterThan(into(2).width)
  })

  it('never lets two dots in a row overlap their tap areas', () => {
    const layout = layoutTree(buildTree(DEMO_PROJECT.versions))
    for (const row of layout.rows) {
      const xs = row.map((n) => layout.pos.get(n)!.x)
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(HIT)
    }
  })

  it('lists each row left to right by drawn position', () => {
    const layout = layoutTree(buildTree(DEMO_PROJECT.versions))
    expect(layout.rows[0]).toEqual([1])
    for (const row of layout.rows) {
      const xs = row.map((n) => layout.pos.get(n)!.x)
      expect([...xs].sort((a, b) => a - b)).toEqual(xs)
    }
    expect(layout.rows.flat().sort((a, b) => a - b)).toEqual(DEMO_PROJECT.versions.map((n) => n.version))
  })

  it('has no layout for an empty tree', () => {
    const layout = layoutTree(buildTree([]))
    expect(layout.pos.size).toBe(0)
    expect(layout.rows).toEqual([])
  })
})

/** Points along an SVG path made of M, L and C commands with absolute coordinates. */
function sample(d: string): Point[] {
  const parts = d.match(/[MLC]|-?\d+(?:\.\d+)?/g)!
  const points: Point[] = []
  let at: Point = { x: 0, y: 0 }
  let i = 0
  const num = () => Number(parts[i++])
  while (i < parts.length) {
    const cmd = parts[i++]
    if (cmd === 'M' || cmd === 'L') {
      const next = { x: num(), y: num() }
      if (cmd === 'L') for (let t = 0; t <= 1; t += 0.02) points.push({ x: at.x + (next.x - at.x) * t, y: at.y + (next.y - at.y) * t })
      at = next
      points.push(at)
    } else {
      const [c1, c2, end] = [{ x: num(), y: num() }, { x: num(), y: num() }, { x: num(), y: num() }]
      for (let t = 0; t <= 1; t += 0.02) {
        const u = 1 - t
        points.push({
          x: u ** 3 * at.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * end.x,
          y: u ** 3 * at.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * end.y,
        })
      }
      at = end
      points.push(end)
    }
  }
  return points
}

/** Where the card floats: right of the tree, as VersionTree places it. */
const cardBeside = (layout: TreeLayout, y: number, height: number) => ({ x: layout.width + 40, y, height })

const nearest = (points: Point[], dot: Point) => Math.min(...points.map((p) => Math.hypot(p.x - dot.x, p.y - dot.y)))

describe('leaderPath', () => {
  // Dm87: v1 the original; v2 and v5 built on it; v4 on v2. v5 sits left of v2 in their row.
  const dm87 = buildTree([v(1), v(2, 1), v(4, 2), v(5, 1)])
  const dm87Layout = layoutTree(dm87)

  it('takes v5’s connector up and over v2, never through it, into the card', () => {
    const layout = dm87Layout
    const v5 = layout.pos.get(5)!
    expect(v5.x).toBeLessThan(layout.pos.get(2)!.x)
    const card = cardBeside(layout, 20, 300)
    const points = sample(leaderPath(layout, 5, card))
    for (const other of [1, 2, 4]) expect(nearest(points, layout.pos.get(other)!)).toBeGreaterThanOrEqual(HIT / 2)
    // It leaves the dot upward and ends on the card's left edge, within the card.
    const firstMove = points.find((p) => p.x !== points[0].x || p.y !== points[0].y)!
    expect(firstMove.y).toBeLessThan(points[0].y)
    expect(Math.abs(firstMove.x - points[0].x)).toBeLessThan(points[0].y - firstMove.y)
    const end = points.at(-1)!
    expect(end.x).toBe(card.x)
    expect(end.y).toBeGreaterThanOrEqual(card.y)
    expect(end.y).toBeLessThanOrEqual(card.y + card.height)
  })

  it('keeps clear of every other dot on a busy tree, whichever version is open', () => {
    const tree = buildTree(DEMO_PROJECT.versions)
    const layout = layoutTree(tree)
    for (const node of tree.nodes) {
      const open = layout.pos.get(node.version)!
      const card = cardBeside(layout, Math.max(20, open.y - 150), 300)
      const points = sample(leaderPath(layout, node.version, card))
      for (const other of tree.nodes) {
        if (other.version === node.version) continue
        expect(nearest(points, layout.pos.get(other.version)!)).toBeGreaterThanOrEqual(HIT / 2)
      }
      expect(points.at(-1)!.x).toBe(card.x)
    }
  })

  it('stays inside the stage from a dot in the top row', () => {
    const layout = dm87Layout
    const top = layout.pos.get(4)!
    expect(top.y).toBe(Math.min(...[...layout.pos.values()].map((p) => p.y)))
    const points = sample(leaderPath(layout, 4, cardBeside(layout, 20, 300)))
    for (const p of points) expect(p.y).toBeGreaterThanOrEqual(0)
  })
})
