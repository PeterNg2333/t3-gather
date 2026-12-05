import { firebaseConfigured } from './firebase.ts'

export function App() {
  return (
    <main className="app">
      <h1>T3 Gather</h1>
      <p>
        Firebase: {firebaseConfigured ? 'configured' : 'not configured (.env.local)'}
      </p>
    </main>
  )
}
