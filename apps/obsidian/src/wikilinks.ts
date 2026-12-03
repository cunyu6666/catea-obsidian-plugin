/**
 * [WHO]: Provides remarkWikilinks
 * [FROM]: Depends on (none)
 * [TO]: Consumed by apps/obsidian/src/ChatMarkdown.tsx
 * [HERE]: apps/obsidian/src/wikilinks.ts - remark plugin turning [[path]] and [[path|label]] in Markdown text nodes into links, leaving code and existing links untouched
 */

/** The subset of an mdast node this plugin reads and writes. */
interface MarkdownNode {
  type: string
  value?: string
  url?: string
  children?: MarkdownNode[]
}

const WIKILINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g

function splitText(value: string): MarkdownNode[] {
  const parts: MarkdownNode[] = []
  let last = 0
  for (const match of value.matchAll(WIKILINK)) {
    const [whole, path, label] = match
    if (match.index > last) parts.push({ type: 'text', value: value.slice(last, match.index) })
    parts.push({
      type: 'link',
      url: encodeURI(path),
      children: [{ type: 'text', value: label || path }],
    })
    last = match.index + whole.length
  }
  if (last < value.length) parts.push({ type: 'text', value: value.slice(last) })
  return parts
}

/** Code and inline code carry their text in `value` without text children, so they are never rewritten. */
function replaceWikilinks(node: MarkdownNode): void {
  if (!node.children || node.type === 'link' || node.type === 'linkReference') return
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text') return splitText(child.value ?? '')
    replaceWikilinks(child)
    return [child]
  })
}

export function remarkWikilinks() {
  return replaceWikilinks
}
