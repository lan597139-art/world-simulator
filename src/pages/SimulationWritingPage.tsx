import { useEffect, useState } from 'react'
import SimulationPage from './SimulationPage'
import WritingPage from './WritingPage'
import '../styles/product-workspace.css'

type Mode = 'simulation' | 'writing'

export default function SimulationWritingPage({
  worldId,
  initialMode = 'simulation',
  seedEventIds,
  simulationAuxiliary = false,
  writingMode = 'narrative',
}: {
  worldId?: string
  initialMode?: Mode
  seedEventIds?: string[]
  simulationAuxiliary?: boolean
  writingMode?: string
}) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [seeds, setSeeds] = useState<string[]>(seedEventIds || [])

  useEffect(() => setMode(initialMode), [initialMode])
  useEffect(() => setSeeds(seedEventIds || []), [seedEventIds?.join(',')])

  return (
    <div className="sw-page">
      <div className="sw-body">
        {mode === 'simulation' ? (
          <SimulationPage
            embedded
            worldId={worldId}
            auxiliary={simulationAuxiliary}
            onWriteChapter={(eventId) => {
              setSeeds([eventId])
              setMode('writing')
            }}
          />
        ) : (
          <WritingPage worldId={worldId} seedEventIds={seeds} productMode={writingMode} />
        )}
      </div>
    </div>
  )
}
