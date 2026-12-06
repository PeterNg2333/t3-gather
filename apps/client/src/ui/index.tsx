import { useMemo } from 'react'
import { AuthGate } from '@/ui/auth/AuthGate.tsx'
import { ShellContext } from './shell.hooks.ts'
import { SkinTheme } from './SkinTheme.tsx'
import { ToastStack } from './ToastStack.tsx'
import type { ShellServices } from './types.ts'

const App = ({ kernel, auth, mode }: ShellServices) => {
  const services = useMemo(() => ({ kernel, auth, mode }), [kernel, auth, mode])

  return (
    <ShellContext value={services}>
      <SkinTheme />
      <AuthGate />
      <ToastStack />
    </ShellContext>
  )
}

export { App }
export { ConfigErrorView } from '@/ui/auth/ConfigErrorView.tsx'
