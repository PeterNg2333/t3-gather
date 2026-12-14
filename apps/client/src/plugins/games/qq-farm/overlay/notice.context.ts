import { createContext, type ReactNode, type RefCallback } from 'react'

const FarmNoticeContext = createContext<{
  register: RefCallback<HTMLDivElement>
  content: ReactNode
} | null>(null)

export { FarmNoticeContext }
