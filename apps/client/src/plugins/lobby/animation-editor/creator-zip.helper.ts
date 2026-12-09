interface ZipEntry {
  path: string
  blob: Blob
}

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

const zipEntries = async (entries: readonly ZipEntry[]): Promise<Blob> => {
  if (entries.length > 0xffff) throw new Error('Too many files for a ZIP package.')
  const encoder = new TextEncoder()
  const parts: BlobPart[] = []
  const directory: BlobPart[] = []
  let offset = 0
  let directoryBytes = 0
  const paths = new Set<string>()

  for (const entry of entries) {
    if (
      !entry.path ||
      entry.path.startsWith('/') ||
      entry.path.includes('..') ||
      paths.has(entry.path)
    )
      throw new Error('Invalid or repeated ZIP path.')
    paths.add(entry.path)
    const path = encoder.encode(entry.path)
    if (path.byteLength > 0xffff || entry.blob.size > 0xffffffff)
      throw new Error('A package file is too large for ZIP.')
    const bytes = new Uint8Array(await entry.blob.arrayBuffer())
    const checksum = crc32(bytes)
    const local = new Uint8Array(30 + path.byteLength)
    const header = new DataView(local.buffer)
    header.setUint32(0, 0x04034b50, true)
    header.setUint16(4, 20, true)
    header.setUint16(6, 0x0800, true)
    header.setUint32(14, checksum, true)
    header.setUint32(18, bytes.byteLength, true)
    header.setUint32(22, bytes.byteLength, true)
    header.setUint16(26, path.byteLength, true)
    local.set(path, 30)
    parts.push(local, entry.blob)

    const central = new Uint8Array(46 + path.byteLength)
    const record = new DataView(central.buffer)
    record.setUint32(0, 0x02014b50, true)
    record.setUint16(4, 20, true)
    record.setUint16(6, 20, true)
    record.setUint16(8, 0x0800, true)
    record.setUint32(16, checksum, true)
    record.setUint32(20, bytes.byteLength, true)
    record.setUint32(24, bytes.byteLength, true)
    record.setUint16(28, path.byteLength, true)
    record.setUint32(42, offset, true)
    central.set(path, 46)
    directory.push(central)
    directoryBytes += central.byteLength
    offset += local.byteLength + bytes.byteLength
    if (offset + directoryBytes > 0xffffffff) throw new Error('ZIP package is too large.')
  }

  const end = new Uint8Array(22)
  const footer = new DataView(end.buffer)
  footer.setUint32(0, 0x06054b50, true)
  footer.setUint16(8, entries.length, true)
  footer.setUint16(10, entries.length, true)
  footer.setUint32(12, directoryBytes, true)
  footer.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end], { type: 'application/zip' })
}

export { zipEntries }
