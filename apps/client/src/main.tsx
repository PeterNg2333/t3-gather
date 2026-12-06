import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// Temporary composition root. Step 16 replaces it with the Milestone 1 demo.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="grid min-h-dvh place-items-center p-8">
      <p className="text-lg">T3 Gather: kernel booting</p>
    </main>
  </StrictMode>,
)
