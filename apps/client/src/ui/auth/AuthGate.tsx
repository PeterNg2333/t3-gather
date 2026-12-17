import { CloudOff, LoaderCircle } from 'lucide-react'
import { useReadable, useShell } from '@/ui/shell.hooks.ts'
import { Workbench } from '@/ui/workbench/Workbench.tsx'
import { RestrictedView } from './RestrictedView.tsx'
import { SetupView } from './SetupView.tsx'
import { SignInView } from './SignInView.tsx'
import { StatusScreen } from './StatusScreen.tsx'

const AuthGate = () => {
  const { auth, kernel } = useShell()
  const { status, access, user, error } = useReadable(auth)
  const session = useReadable(kernel.session)
  const signOut = { label: 'Sign out', onClick: () => void auth.signOut() }

  if (status === 'unknown') {
    return <StatusScreen icon={LoaderCircle} busy title="Opening T3 Gather…" />
  }
  if (status === 'signed-out') {
    return <SignInView error={error} />
  }
  if (access === 'granted') {
    if (session?.needsSetup) {
      return <SetupView key={session.me.uid} session={session} />
    }
    return <Workbench />
  }
  if (access === 'denied') {
    return <RestrictedView email={user?.email ?? null} reason={error} signOut={signOut} />
  }
  return error ? (
    <StatusScreen icon={CloudOff} title="Could not join the office" action={signOut}>
      <p role="alert">{error}</p>
    </StatusScreen>
  ) : (
    <StatusScreen icon={LoaderCircle} busy title="Joining the office…" />
  )
}

export { AuthGate }
