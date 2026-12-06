import { ShieldAlert } from 'lucide-react'
import type { StatusAction } from './StatusScreen.tsx'
import { StatusScreen } from './StatusScreen.tsx'

interface RestrictedViewProps {
  email: string | null
  reason: string | null
  signOut: StatusAction
}

const RestrictedView = ({ email, signOut }: RestrictedViewProps) => (
  <StatusScreen icon={ShieldAlert} title="This office is invite-only" action={signOut}>
    {email && <p className="break-all text-(--text)">{email}</p>}
  </StatusScreen>
)

export { RestrictedView }
