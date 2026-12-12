import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createDocumentTabActivity, createFirebaseBackend } from '@/kernel/firebase/index.ts'
import { createKernel, type Plugin } from '@/kernel/sdk.ts'
import { App, ConfigErrorView } from '@/ui/index.tsx'
import { readSavedSkinId } from '@/ui/skin.helper.ts'
import { applyDisplayMode, readDisplayMode } from '@/ui/display-mode.helper.ts'
import './index.css'

applyDisplayMode(readDisplayMode())

const backend = createFirebaseBackend({
  env: import.meta.env,
  tab: createDocumentTabActivity(document),
})
const root = createRoot(document.getElementById('root')!)

if (backend.status === 'missing') {
  root.render(
    <StrictMode>
      <ConfigErrorView problems={backend.problems} />
    </StrictMode>,
  )
  import.meta.hot?.dispose(() => root.unmount())
} else {
  const kernel = createKernel({ initialSkinId: readSavedSkinId(), session: backend.session })
  const plugins = import.meta.glob<Plugin>('./plugins/**/plugin.ts', {
    eager: true,
    import: 'default',
  })
  kernel.host.boot(Object.values(plugins))
  root.render(
    <StrictMode>
      <App
        kernel={kernel}
        auth={backend.auth}
        mode={backend.mode}
        resetCache={backend.resetCache}
      />
    </StrictMode>,
  )
  import.meta.hot?.dispose(async () => {
    root.unmount()
    kernel.dispose()
    await backend.dispose()
  })
}
