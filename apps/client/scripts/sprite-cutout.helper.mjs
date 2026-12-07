class SpriteCutout {
  constructor(image, rect) {
    this.image = image
    this.rect = rect
    this.pixels = Buffer.alloc(rect.w * rect.h * 4)
    this.matte = new Uint8Array(rect.w * rect.h)
    this.candidates = new Uint8Array(rect.w * rect.h)
    this.queue = []
  }

  isEdge(index) {
    const x = index % this.rect.w
    const y = Math.floor(index / this.rect.w)
    return x === 0 || y === 0 || x === this.rect.w - 1 || y === this.rect.h - 1
  }

  isMatteColor(r, g, b) {
    return g < 110 && Math.min(r, b) > 70 && Math.min(r, b) - g > 35 && Math.abs(r - b) < 120
  }

  copyRegion() {
    const { image, rect } = this
    for (let index = 0; index < this.matte.length; index++) {
      const x = index % rect.w
      const y = Math.floor(index / rect.w)
      const start = ((y + rect.y) * image.width + x + rect.x) * 4
      const [r, g, b] = image.rgba.subarray(start, start + 3)
      image.rgba.copy(this.pixels, index * 4, start, start + 4)
      this.candidates[index] = Number(this.isMatteColor(r, g, b))
      if (this.candidates[index] && (this.isEdge(index) || Math.min(r, b) > 180)) {
        this.matte[index] = 1
        this.queue.push(index)
      }
    }
  }

  expandMatte(index) {
    const width = this.rect.w
    const neighbors = [
      index - width,
      index + width,
      ...(index % width ? [index - 1] : []),
      ...(index % width < width - 1 ? [index + 1] : []),
    ]
    for (const next of neighbors) {
      if (next < 0 || next >= this.matte.length || !this.candidates[next] || this.matte[next])
        continue
      this.matte[next] = 1
      this.queue.push(next)
    }
  }

  visitComponent(index, component, visited) {
    const { w, h } = this.rect
    const x = index % w
    const y = Math.floor(index / w)
    const offsets = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy]))
    for (const [dx, dy] of offsets) {
      const nx = x + dx
      const ny = y + dy
      const next = ny * w + nx
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || visited[next] || this.matte[next]) continue
      visited[next] = 1
      component.push(next)
    }
  }

  traceComponent(start, visited) {
    const component = [start]
    visited[start] = 1
    for (let head = 0; head < component.length; head++) {
      this.visitComponent(component[head], component, visited)
    }
    return component
  }

  removeEdgeNoise() {
    const visited = new Uint8Array(this.matte.length)
    for (let start = 0; start < this.matte.length; start++) {
      if (this.matte[start] || visited[start]) continue
      const component = this.traceComponent(start, visited)
      const edge = component.some((index) => this.isEdge(index))
      if (edge && component.length < this.matte.length * 0.05)
        component.forEach((index) => {
          this.matte[index] = 1
        })
    }
  }

  applyMatte() {
    let left = this.rect.w,
      top = this.rect.h,
      right = 0,
      bottom = 0
    for (let index = 0; index < this.matte.length; index++) {
      if (this.matte[index]) {
        this.pixels.fill(0, index * 4, index * 4 + 4)
        continue
      }
      const x = index % this.rect.w
      const y = Math.floor(index / this.rect.w)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    return { pixels: this.pixels, left, top, width: right - left + 1, height: bottom - top + 1 }
  }

  extract() {
    this.copyRegion()
    for (let head = 0; head < this.queue.length; head++) this.expandMatte(this.queue[head])
    this.removeEdgeNoise()
    return this.applyMatte()
  }
}

export { SpriteCutout }
