let tail: Promise<void> = Promise.resolve()

const runPersonalDecode = <TValue>(task: () => Promise<TValue>): Promise<TValue> => {
  const next = tail.then(task)
  tail = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

export { runPersonalDecode }
