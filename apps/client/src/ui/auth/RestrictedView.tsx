import { ShieldAlert } from 'lucide-react'
import type { StatusAction } from './StatusScreen.tsx'
import { StatusScreen } from './StatusScreen.tsx'

interface RestrictedViewProps {
  email: string | null
  reason: string | null
  signOut: StatusAction
}

const RestrictedView = ({ email, reason, signOut }: RestrictedViewProps) => (
  <StatusScreen icon={ShieldAlert} title="This office is invite-only" action={signOut}>
    <p>
      <strong className="text-(--text)">{email ?? 'This account'}</strong> is not on the T3 Gather
      allowlist. Ask a teammate to add you, then sign in again.
    </p>
    {reason && (
      <p className="rounded-lg bg-black/30 px-3 py-2 font-mono text-xs break-words text-white/60">
        {reason}
      </p>
    )}
  </StatusScreen>
)

export { RestrictedView }
