const officeRenderer = (): 'auto' | 'canvas' => {
  try {
    const gl = document
      .createElement('canvas')
      .getContext('webgl', { failIfMajorPerformanceCaveat: true })
    if (!gl) return 'canvas'
    const release = gl.getExtension('WEBGL_lose_context')
    try {
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      if (!debug) return 'auto'
      const renderer: unknown = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      return typeof renderer === 'string' &&
        /SwiftShader|llvmpipe|softpipe|software rasterizer|Microsoft Basic Render/i.test(renderer)
        ? 'canvas'
        : 'auto'
    } finally {
      release?.loseContext()
    }
  } catch {
    return 'auto'
  }
}

export { officeRenderer }
