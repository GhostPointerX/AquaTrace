import { lazy, Suspense, useCallback, useState } from 'react'
import { Nav } from './components/Nav'
import { Hero } from './components/Hero'
import { Ticker } from './components/Ticker'
import { OceanMap } from './components/OceanMap'
import { AlertStream, CandidateCard } from './components/Intel'
import { Matrix } from './components/Matrix'
import { Reports } from './components/Reports'
import { Footer } from './components/Footer'
import { DossierModal } from './components/DossierModal'
import { Pipeline } from './components/Pipeline'
import { SeaState } from './components/SeaState'
import { Container } from './components/ui'
import { vessels, type Vessel } from './data'
import { usePath } from './router'

const Tracker = lazy(() => import('./pages/Tracker'))
const WhoDischarged = lazy(() => import('./pages/WhoDischarged'))
const SarLab = lazy(() => import('./pages/SarLab'))

export default function App() {
  const path = usePath()
  if (path.startsWith('/tracker')) {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#04070c]" />}>
        <Tracker />
      </Suspense>
    )
  }
  if (path.startsWith('/who-discharged')) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-cream" />}>
        <WhoDischarged />
      </Suspense>
    )
  }
  if (path.startsWith('/sar-lab')) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-cream" />}>
        <SarLab />
      </Suspense>
    )
  }
  return <Dashboard />
}

function Dashboard() {
  const [dossier, setDossier] = useState<Vessel | null>(null)
  const close = useCallback(() => setDossier(null), [])

  return (
    <div className="min-h-screen bg-cream">
      <Nav />
      <main>
        <Hero />
        <Ticker />
        <Container className="pt-8">
          <Pipeline />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <OceanMap />
              <SeaState />
            </div>
            <aside>
              <CandidateCard onDossier={() => setDossier(vessels[0])} />
              <AlertStream />
            </aside>
          </div>
          <Matrix onDetails={setDossier} />
          <Reports />
        </Container>
      </main>
      <Footer />
      {dossier && <DossierModal vessel={dossier} onClose={close} />}
    </div>
  )
}
