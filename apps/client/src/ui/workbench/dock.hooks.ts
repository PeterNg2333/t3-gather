import { useEffect, type RefObject } from 'react'

const useDockMenuPlacement = (
  expanded: boolean,
  menuId: string,
  toggle: RefObject<HTMLButtonElement | null>,
): void => {
  useEffect(() => {
    if (!expanded) return
    const menu = document.getElementById(menuId)
    const button = toggle.current
    if (!menu || !button) return
    const place = () => {
      const bounds = button.getBoundingClientRect()
      menu.style.right = `${Math.max(12, window.innerWidth - bounds.right)}px`
      menu.style.bottom = `${window.innerHeight - bounds.top + 8}px`
      menu.style.maxHeight = `${Math.max(0, bounds.top - 16)}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [expanded, menuId, toggle])
}

export { useDockMenuPlacement }
