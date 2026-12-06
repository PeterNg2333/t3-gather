import { CloudOff } from 'lucide-react'
import { StatusScreen } from './StatusScreen.tsx'

const ConfigErrorView = ({ problems }: { problems: readonly string[] }) => (
  <StatusScreen icon={CloudOff} title="Firebase is not configured">
    <ul
      role="alert"
      className="max-h-24 space-y-1 overflow-auto rounded-lg bg-black/30 px-4 py-3 text-left font-mono text-xs break-words text-rose-200"
    >
      {problems.map((problem) => (
        <li key={problem}>{problem}</li>
      ))}
    </ul>
  </StatusScreen>
)

export { ConfigErrorView }
