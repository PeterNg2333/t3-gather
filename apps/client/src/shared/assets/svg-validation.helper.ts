const validateSvgAttribute = (attr: Attr): void => {
  if (attr.name === 'xmlns' || attr.name.startsWith('xmlns:')) return
  if (
    /^on/i.test(attr.name) ||
    /@import|javascript:|https?:|\/\//i.test(attr.value) ||
    (/href$/i.test(attr.name) && !attr.value.startsWith('#')) ||
    [...attr.value.matchAll(/url\(([^)]*)\)/gi)].some(
      (match) =>
        !match[1]
          .trim()
          .replace(/^['"]|['"]$/g, '')
          .startsWith('#'),
    )
  )
    throw new Error('SVG must not contain active content or external resources.')
}

const validateSvgElement = (element: Element): void => {
  if (
    [
      'script',
      'foreignobject',
      'iframe',
      'object',
      'embed',
      'image',
      'style',
      'animate',
      'animatetransform',
      'set',
    ].includes(element.localName.toLowerCase())
  )
    throw new Error('SVG must contain static shapes without scripts, images, or stylesheets.')
  Array.from(element.attributes).forEach(validateSvgAttribute)
}

const validateSvg = (text: string): void => {
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text))
    throw new Error('SVG must be self-contained.')
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg')
    throw new Error('Invalid SVG image.')
  doc.querySelectorAll('*').forEach(validateSvgElement)
}

export { validateSvg }
