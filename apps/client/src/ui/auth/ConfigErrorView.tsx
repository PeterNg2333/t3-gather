import { CloudOff } from 'lucide-react'
import { StatusScreen } from './StatusScreen.tsx'

const ConfigErrorView = ({ problems }: { problems: readonly string[] }) => (
  <StatusScreen icon={CloudOff} title="Firebase is not configured">
    <p>
      Set the <code className="font-mono">VITE_FIREBASE_*</code> values for this build, or run the
      dev server against the local emulators.
    </p>
    <ul className="space-y-1 rounded-lg bg-black/30 px-4 py-3 text-left font-mono text-xs text-rose-200">
      {problems.map((problem) => (
        <li key={problem}>{problem}</li>
      ))}
    </ul>
  </StatusScreen>
)

export { ConfigErrorView }
