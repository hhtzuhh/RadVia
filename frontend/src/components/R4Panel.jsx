import { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'

const API_BASE = 'http://localhost:8000'
const BBOX_COLORS = ['#FF3B30', '#007AFF', '#34C759', '#FF9500', '#AF52DE']

const STEP_IDLE    = 'idle'
const STEP_RUNNING = 'running'
const STEP_DONE    = 'done'

export default function R4Panel({ patient, onHeatmapReady, onBboxReady, bboxThinking }) {
  const [heatmapStep,   setHeatmapStep]   = useState(STEP_IDLE)
  const [bboxStep,      setBboxStep]      = useState(STEP_IDLE)
  const [bboxChips,     setBboxChips]     = useState([])
  const [showThinking,  setShowThinking]  = useState(false)

  // Reset step state when patient changes
  useEffect(() => {
    setHeatmapStep(STEP_IDLE)
    setBboxStep(STEP_IDLE)
    setBboxChips([])
    setShowThinking(false)
  }, [patient?.subject_id])

  async function runHeatmap() {
    if (!patient || heatmapStep === STEP_RUNNING) return
    setHeatmapStep(STEP_RUNNING)
    try {
      const resp = await fetch(`${API_BASE}/heatmap/${patient.subject_id}`)
      if (!resp.ok) throw new Error(resp.status)
      const { heatmap_b64 } = await resp.json()
      onHeatmapReady(heatmap_b64)
      setHeatmapStep(STEP_DONE)
    } catch {
      setHeatmapStep(STEP_IDLE)
    }
  }

  async function runBbox() {
    if (!patient || bboxStep === STEP_RUNNING) return
    setBboxStep(STEP_RUNNING)
    setBboxChips([])
    try {
      const resp = await fetch(`${API_BASE}/cxr/bbox/${patient.subject_id}`)
      if (!resp.ok) throw new Error(resp.status)
      const { findings, thinking } = await resp.json()
      onBboxReady(findings, thinking)
      setBboxChips(findings.map((f, i) => ({ ...f, colorIdx: i })))
      setBboxStep(STEP_DONE)
    } catch {
      setBboxStep(STEP_IDLE)
    }
  }

  return (
    <div className="r4-steps-only">
      <div className="r4-steps">

        {/* Step 1 — Heatmap */}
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
            <button className="r4-run-btn" onClick={runHeatmap} disabled={heatmapStep === STEP_RUNNING}>
              {heatmapStep === STEP_RUNNING
                ? <><span className="r4-spinner" /> Running…</>
                : <>▶ Run Heatmap</>}
            </button>
          )}
        </div>

        {/* Step 2 — MedGemma Vision BBox */}
        <div className={`r4-step ${bboxStep === STEP_DONE ? 'r4-step--done' : ''}`}>
          <div className="r4-step-header">
            <span className="r4-step-num">2</span>
            <span className="r4-step-title">MedGemma Vision</span>
            {bboxStep === STEP_DONE && <span className="r4-step-badge">✓ Done</span>}
          </div>
          <div className="r4-step-desc">
            MedGemma 4B IT generates bounding boxes for top ELIXR-C findings (prob &gt; 0.5).
          </div>
          {bboxStep !== STEP_DONE && (
            <button className="r4-run-btn" onClick={runBbox} disabled={bboxStep === STEP_RUNNING}>
              {bboxStep === STEP_RUNNING
                ? <><span className="r4-spinner" /> Running…</>
                : <>▶ Generate BBox</>}
            </button>
          )}

          {/* Finding chips */}
          {bboxChips.length > 0 && (
            <div className="r4-bbox-chips">
              {bboxChips.map((f) => (
                <span key={f.label} className="r4-bbox-chip"
                  style={{ borderColor: BBOX_COLORS[f.colorIdx % BBOX_COLORS.length], color: BBOX_COLORS[f.colorIdx % BBOX_COLORS.length] }}>
                  {f.label} {(f.prob * 100).toFixed(0)}%
                </span>
              ))}
            </div>
          )}

          {/* Thinking trace — toggled, expands inside R4 col only */}
          {bboxThinking && (
            <div className="r4-thinking">
              <button
                className={`r4-thinking-toggle ${showThinking ? 'r4-thinking-toggle--open' : ''}`}
                onClick={() => setShowThinking(v => !v)}
              >
                🧠 MedGemma reasoning
                <span className="r4-thinking-chevron">{showThinking ? '▲' : '▼'}</span>
              </button>
              {showThinking && (
                <div className="r4-thinking-body">
                  <ReactMarkdown>{bboxThinking}</ReactMarkdown>
                </div>
              )}
            </div>
          )}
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
          <button className="r4-run-btn" disabled>▶ Validate &amp; Adjust</button>
        </div>

      </div>
    </div>
  )
}
