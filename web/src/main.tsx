import { createRoot } from 'react-dom/client'

const root = document.getElementById('root')
if (!root) throw new Error('T3 Gather root element is missing.')

const app = createRoot(root)
if (import.meta.env.MODE !== 'cloud' && new URLSearchParams(window.location.search).get('game') === 'starship') {
  void import('./games/starship/Starship').then(({ Starship }) => app.render(<Starship />))
} else if (import.meta.env.MODE === 'firebase') {
  void import('./firebase/FirebaseApp').then(({ FirebaseApp }) => app.render(<FirebaseApp />))
} else {
  void import('./App').then(({ App }) => app.render(<App />))
}
