const DECOR_CONFIG = {
  placeholder: {
    top: 0xb08b66,
    front: 0x7a5a3f,
    edge: 0x3f2c1d,
    flat: 0x94a3b8,
    flatAlpha: 0.35,
    frontShare: 0.35,
    radius: 6,
  },
  zone: {
    fill: 0xffffff,
    fillAlpha: 0.05,
    lineAlpha: 0.16,
    inset: 2,
    radius: 10,
  },
  label: {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: '11px',
    color: '#e2e8f0',
    pill: 0x0f172a,
    pillAlpha: 0.62,
    paddingX: 8,
    paddingY: 3,
    marginTop: 6,
  },
} as const

export { DECOR_CONFIG }
