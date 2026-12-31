const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isStringMap = (value: unknown): value is Record<string, string> =>
  isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string')

const encodeJsonLine = (frame: unknown): string =>
  `${JSON.stringify(frame).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')}\n`

const createLineSplitter = (onLine: (line: string) => void): ((chunk: string | Buffer) => void) => {
  let rest = ''
  return (chunk) => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8')
    const lines = (rest + text).split('\n')
    rest = lines.pop() ?? ''
    for (const raw of lines) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
      if (line.trim()) onLine(line)
    }
  }
}

export { createLineSplitter, encodeJsonLine, isRecord, isStringMap }
