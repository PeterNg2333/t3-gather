import type { ContentKey } from '@/kernel/ports/content.port.ts'

interface ContentKeyParts {
  kind: string
  scope: readonly string[]
  version: string
  name: string
  sha256: string
}

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const SHA256 = /^[a-f0-9]{64}$/
const KEY = /^[a-z][a-z0-9-]{0,31}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}){3,10}#[a-f0-9]{64}$/

const contentKey = ({ kind, scope, version, name, sha256 }: ContentKeyParts): ContentKey | null => {
  const segments = [...scope, version, name]
  const key = `${[kind, ...segments].join('/')}#${sha256}`
  return segments.every((segment) => SEGMENT.test(segment)) && SHA256.test(sha256) && KEY.test(key)
    ? (key as ContentKey)
    : null
}

export { contentKey }
export type { ContentKeyParts }
