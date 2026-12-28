import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/index.css'
import { startTheme } from './lib/theme'
import { startTogether } from './lib/togetherRide'

// Before the first render. The script in index.html has already set the theme for the first paint.
startTheme()
startTogether()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
