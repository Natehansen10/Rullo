import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RemotePage } from './components/RemotePage'
import './styles/index.css'
import './styles/remote.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RemotePage />
  </StrictMode>,
)
