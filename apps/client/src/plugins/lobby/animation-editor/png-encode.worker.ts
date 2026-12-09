import optimise from '@jsquash/oxipng/optimise.js'

interface EncodeResponse {
  bytes?: ArrayBuffer
  error?: string
}

self.addEventListener('message', (event: MessageEvent<ImageData>) => {
  void optimise(event.data, { level: 3, interlace: false, optimiseAlpha: false })
    .then((bytes) => self.postMessage({ bytes } satisfies EncodeResponse))
    .catch((cause: unknown) =>
      self.postMessage({
        error: cause instanceof Error ? cause.message : 'Could not optimize PNG.',
      } satisfies EncodeResponse),
    )
})
