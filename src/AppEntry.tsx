import { useEffect, useState } from 'react'
import App from './App'
import { AppGuard } from './components/Guards'
import { DemoBar } from './components/DemoBar'
import { useRide } from './hooks/useRide'
import { isDemo } from './lib/demo'
import { keepOfflineCopy } from './lib/offline'
import { startTogether } from './lib/togetherRide'

startTogether()

/** The app, apart from the landing page: its own download. A demo ride adds a bar of its own. */
export default function AppEntry() {
  useEffect(keepOfflineCopy, [])
  return <AppGuard>{isDemo() ? <Demo /> : <App />}</AppGuard>
}

/** The app waits for the demo's road, so the world is built once, not first as a flat road. */
function Demo() {
  const s = useRide()
  const [set, setSet] = useState(false)
  useEffect(() => {
    if (s.course) setSet(true)
  }, [s.course])
  return (
    <>
      {set ? <App /> : <p className="p-8 text-fg-muted">Getting your demo ride ready.</p>}
      <DemoBar />
    </>
  )
}
