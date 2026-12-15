import { useEffect, useState, type RefObject } from 'react'

const useElementWidth = (ref: RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const updateWidth = () => {
      const next = Math.round(element.getBoundingClientRect().width)
      setWidth((current) => (current === next ? current : next))
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateWidth)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])

  return width
}

export { useElementWidth }
