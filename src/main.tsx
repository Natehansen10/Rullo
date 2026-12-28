import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import { isDemo, leaveDemo, startDemo } from './lib/demo'
import { startTheme } from './lib/theme'
import { Root } from './Root'

// A demo ride swaps the page's storage before any code that reads it runs. Root asks for the app's
// code as it is imported, but that code cannot run before this line does.
if (isDemo()) {
  try {
    startDemo()
  } catch (err) {
    leaveDemo('#/welcome')
    throw err
  }
}

// Before the first render. The script in index.html has already set the theme for the first paint.
startTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
