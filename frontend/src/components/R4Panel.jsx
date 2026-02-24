import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const API_BASE = 'http://localhost:8000'

const STEP_IDLE    = 'idle'
const STEP_RUNNING = 'running'
const STEP_DONE    = 'done'

export default function R4Panel({ patient }) {
  const [heatmapB64, setHeatmapB64]   = useState(null)
  const [heatmapStep, setHeatmapStep] = useState(STEP_IDLE)

  // Reset when patient changes
  useEffect(() => {
    setHeatmapB64(null)
    setHeatmapStep(STEP_IDLE)
  }, [patient?.subject_id])

  async function runHeatmap() {
    if (!patient || heatmapStep === STEP_RUNNING) return
    setHeatmapStep(STEP_RUNNING)
    try {
      const resp = await fetch(`${API_BASE}/heatmap/${patient.subject_id}`)
      if (!resp.ok) throw new Error(resp.status)
      const { heatmap_b64 } = await resp.json()
      setHeatmapB64(heatmap_b64)
      setHeatmapStep(STEP_DONE)
    } catch {
      setHeatmapStep(STEP_IDLE)
    }
  }

  if (!patient) {
    return (
      <div className="r4-panel">
        <div className="r4-empty">
          <div className="r4-empty-icon">🔬</div>
          <div className="r4-empty-text">Select a patient to run R4 analysis</div>
        </div>
      </div>
    )
  }

  return (
    <div className="r4-panel">
      <div className="r4-header">
        <div className="r4-header-title">R4 Analysis</div>
        <div className="r4-header-sub">Agentic Heatmap Validator</div>
      </div>

      {/* X-ray + heatmap overlay */}
      <div className="r4-xray-card">
        <div className="xray-wrapper">
          <img
            className="xray-base"
            src={`${API_BASE}/static/images/${patient.subject_id}.jpg`}
            alt="CXR"
          />
          <AnimatePresence>
            {heatmapB64 && (
              <motion.img
                className="xray-heatmap"
                src={`data:image/png;base64,${heatmapB64}`}
                alt="Heatmap"
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.75 }}
                transition={{ duration: 0.6 }}
              />
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Step cards */}
      <div className="r4-steps">

        {/* Step 1 — CXR Foundation heatmap */}
        <div className={`r4-step ${heatmapStep === STEP_DONE ? 'r4-step--done' : ''}`}>
          <div className="r4-step-header">
            <span className="r4-step-num">1</span>
            <span className="r4-step-title">CXR Foundation Model</span>
            {heatmapStep === STEP_DONE && <span className="r4-step-badge">✓ Done</span>}
          </div>
          <div className="r4-step-desc">
            ELIXR-C spatial activation — highlights regions of pathological concern.
          </div>
          {heatmapStep !== STEP_DONE && (
            <button
              className="r4-run-btn"
              onClick={runHeatmap}
              disabled={heatmapStep === STEP_RUNNING}
            >
              {heatmapStep === STEP_RUNNING ? (
                <><span className="r4-spinner" /> Running…</>
              ) : (
                <>▶ Run Heatmap</>
              )}
            </button>
          )}
        </div>

        {/* Step 2 — MedGemma Vision BBox */}
        <div className="r4-step r4-step--locked">
          <div className="r4-step-header">
            <span className="r4-step-num">2</span>
            <span className="r4-step-title">MedGemma Vision</span>
            <span className="r4-step-badge r4-step-badge--soon">Coming</span>
          </div>
          <div className="r4-step-desc">
            MedGemma 4B IT generates a bounding box for the primary finding.
            Requires vision endpoint deployment.
          </div>
          <button className="r4-run-btn" disabled>
            ▶ Generate BBox
          </button>
        </div>

        {/* Step 3 — R4 Validator */}
        <div className="r4-step r4-step--locked">
          <div className="r4-step-header">
            <span className="r4-step-num">3</span>
            <span className="r4-step-title">R4 Validator</span>
            <span className="r4-step-badge r4-step-badge--soon">Coming</span>
          </div>
          <div className="r4-step-desc">
            Computes IoU between heatmap hotspot and MedGemma BBox.
            If overlap is low, triggers re-analysis with heatmap context injected.
          </div>
          <button className="r4-run-btn" disabled>
            ▶ Validate &amp; Adjust
          </button>
        </div>

      </div>
    </div>
  )
}
