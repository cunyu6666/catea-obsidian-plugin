/**
 * [WHO]: Provides remarkWikilinks
 * [FROM]: Depends on (none)
 * [TO]: Consumed by apps/obsidian/src/ChatMarkdown.tsx
 * [HERE]: apps/obsidian/src/wikilinks.ts - rewrite wikilinks outside code and links using the parsed Markdown source ranges
 */

interface MarkdownNode {
  type: string
  position?: { start: { offset?: number }; end: { offset?: number } }
  children?: MarkdownNode[]
}

interface SourceRange {
  start: number
  end: number
}

// An unescaped opening bracket starts a new match. Aliases can span lines.
const WIKILINK = /\[\[([^[\]|\r\n]+)(?:\|((?:\\(?:\r?\n|[^\r\n])|[^\\[\]\r\n]|\r?\n)+))?\]\]/g
const protectedTypes = new Set(['code', 'inlineCode', 'link', 'linkReference'])

function collectRanges(
  node: MarkdownNode,
  protectedRanges: SourceRange[],
  inlineBlocks: SourceRange[],
) {
  const protect = protectedTypes.has(node.type)
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (start !== undefined && end !== undefined) {
    if (protect) protectedRanges.push({ start, end })
    if (node.type === 'paragraph' || node.type === 'heading') inlineBlocks.push({ start, end })
  }
  if (!protect)
    for (const child of node.children ?? []) collectRanges(child, protectedRanges, inlineBlocks)
}

function escapedAt(source: string, start: number): boolean {
  let cursor = start
  while (source[cursor - 1] === '\\') cursor--
  return (start - cursor) % 2 === 1
}

export function remarkWikilinks(this: { parse(source: string): MarkdownNode }) {
  return (tree: MarkdownNode, file: { value: string | Uint8Array }) => {
    const source = String(file.value)
    if (!source.includes('[[')) return
    const ranges: SourceRange[] = []
    const inlineBlocks: SourceRange[] = []
    collectRanges(tree, ranges, inlineBlocks)
    ranges.sort((a, b) => a.start - b.start)

    // Rewrite source spans so GFM table pipes and Markdown inside link labels
    // are interpreted only after the enclosing wikilink is recognized.
    let rewritten = ''
    let last = 0
    let rangeIndex = 0
    let blockIndex = 0
    for (const match of source.matchAll(WIKILINK)) {
      const [whole, path, label] = match
      const start = match.index
      const end = start + whole.length
      while (rangeIndex < ranges.length && ranges[rangeIndex].end <= start) rangeIndex++
      if (ranges[rangeIndex]?.start < end || escapedAt(source, start)) continue
      if (whole.includes('\n')) {
        while (blockIndex < inlineBlocks.length && inlineBlocks[blockIndex].end <= start)
          blockIndex++
        const block = inlineBlocks[blockIndex]
        if (!block || block.start > start || block.end < end) continue
      }
      rewritten += source.slice(last, start) + `[${label || path}](<${encodeURI(path)}>)`
      last = end
    }
    if (last > 0) return this.parse(rewritten + source.slice(last))
  }
}
