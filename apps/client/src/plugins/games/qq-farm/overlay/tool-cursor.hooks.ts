import { useCallback } from 'react'
import { loadToolCursor } from './tool-cursor.helper.ts'

const useToolCursor = (icon: string | null) =>
  useCallback(
    (node: HTMLDivElement | null): (() => void) | void => {
      if (!icon || !node) return
      let active = true
      void loadToolCursor(icon).then((cursor) => {
        if (active) node.style.setProperty('--farm-cursor', cursor)
      })
      return () => {
        active = false
        node.style.removeProperty('--farm-cursor')
      }
    },
    [icon],
  )

export { useToolCursor }
