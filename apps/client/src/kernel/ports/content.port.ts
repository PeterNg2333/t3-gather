type ContentKey = string & { readonly __brand: 'ContentKey' }

type ContentPriority = 'self' | 'visible' | 'gallery'

interface ContentKind<TValue> {
  name: string
  maxBytes: number
  encode(value: TValue): Blob
  decode(blob: Blob): Promise<TValue | null>
}

interface ContentStore {
  load<TValue>(
    key: ContentKey,
    kind: ContentKind<TValue>,
    fetch: () => Promise<TValue | null>,
    priority: ContentPriority,
  ): Promise<TValue | null>
  usageBytes(): Promise<number | null>
  clear(): Promise<void>
  enabled(): boolean
  setEnabled(enabled: boolean): Promise<void>
}

export type { ContentKey, ContentKind, ContentPriority, ContentStore }
