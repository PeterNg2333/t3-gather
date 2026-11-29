const prefersReducedMotion = (): boolean => {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  } catch {
    return false
  }
}

const triggerShake = (
  element: HTMLElement | null,
  enabled: boolean,
  intensity = 6,
  durationMs = 260,
) => {
  if (!enabled || !element || intensity <= 0 || prefersReducedMotion()) return

  try {
    navigator.vibrate?.(30)
  } catch {
    // Ignore blocked vibration inside embedded webviews.
  }

  const start = performance.now()
  const step = (now: number) => {
    const progress = (now - start) / durationMs
    if (progress >= 1) {
      element.style.transform = ''
      return
    }
    const amplitude = intensity * (1 - progress)
    const dx = (Math.random() * 2 - 1) * amplitude
    const dy = (Math.random() * 2 - 1) * amplitude
    element.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

const sendOsNotification = (title: string, body: string, enabled: boolean) => {
  if (!enabled) return
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body })
    }
  } catch {
    // Ignore blocked Notification API inside sandboxed frames.
  }
}

const requestOsNotificationPermission = async (): Promise<NotificationPermission | 'unsupported'> => {
  try {
    if (typeof Notification === 'undefined') return 'unsupported'
    if (Notification.permission !== 'default') return Notification.permission
    return await Notification.requestPermission()
  } catch {
    return 'unsupported'
  }
}

export {
  requestOsNotificationPermission,
  sendOsNotification,
  triggerShake,
}
