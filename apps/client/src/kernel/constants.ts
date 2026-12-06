const KERNEL_HOST_CONFIG = {
  defaultSkinId: 'default',
  roomIdPattern: /^[A-Za-z0-9-]{1,64}$/,
  ownedEvents: new Set<string>(['ui:toast', 'skin:changed', 'game:launch', 'game:exit']),
} as const

export { KERNEL_HOST_CONFIG }
