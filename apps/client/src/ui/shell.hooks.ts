import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'
import type { PluginHostState, Readable } from '@/kernel/sdk.ts'
import type { ShellServices } from './types.ts'

const ShellContext = createContext<ShellServices | null>(null)

const useShell = (): ShellServices => {
  const services = useContext(ShellContext)
  if (!services) {
    throw new Error('useShell must run inside the ui/ App')
  }
  return services
}

const useReadable = <TValue>(readable: Readable<TValue>): TValue => {
  const subscribe = useCallback((onChange: () => void) => readable.subscribe(onChange), [readable])
  return useSyncExternalStore(subscribe, () => readable.get())
}

const useHostState = <TSlice>(select: (state: PluginHostState) => TSlice): TSlice => {
  const { host } = useShell().kernel
  const subscribe = useCallback((onChange: () => void) => host.subscribe(onChange), [host])
  return useSyncExternalStore(subscribe, () => select(host.getState()))
}

export { ShellContext, useHostState, useReadable, useShell }
