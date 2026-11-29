import type { ComponentChildren } from 'preact'

const inlineTokenPattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|https?:\/\/[^\s<]+)/g

const renderInline = (line: string, keyPrefix: string): ComponentChildren[] => {
  const nodes: ComponentChildren[] = []
  let lastIndex = 0
  let partIndex = 0
  inlineTokenPattern.lastIndex = 0

  let match = inlineTokenPattern.exec(line)
  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${keyPrefix}-${partIndex++}`
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      nodes.push(
        <a key={key} href={token} target="_blank" rel="noopener noreferrer">
          {token}
        </a>,
      )
    } else {
      nodes.push(token)
    }
    lastIndex = match.index + token.length
    match = inlineTokenPattern.exec(line)
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex))
  }
  return nodes
}

const MarkdownText = ({ text }: { text: string }) => {
  const lines = text.split(/\r?\n/)
  return (
    <span class="md-text">
      {lines.map((line, index) => (
        <span key={index}>
          {renderInline(line, String(index))}
          {index < lines.length - 1 && <br />}
        </span>
      ))}
    </span>
  )
}

export { MarkdownText }
