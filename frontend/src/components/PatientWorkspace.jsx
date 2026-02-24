import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import MicButton from './MicButton'
import R4Panel from './R4Panel'

const API_BASE = 'http://localhost:8000'
const BBOX_COLORS = ['#FF3B30', '#007AFF', '#34C759', '#FF9500', '#AF52DE']

function getUrgency(score) {
  if (score >= 8) return 'stat'
  if (score >= 5) return 'urgent'
  return 'routine'
}

function AssessmentBody({ data }) {
  if (typeof data === 'string') return <p style={{ whiteSpace: 'pre-wrap' }}>{data}</p>
  const sections = [
    { key: 'assessment',     label: 'Assessment' },
    { key: 'key_findings',   label: 'Key Findings' },
    { key: 'rationale',      label: 'Rationale' },
    { key: 'recommendation', label: 'Recommendation' },
  ]
  return (
    <div className="assessment-sections">
      {sections.map(({ key, label }) =>
        data[key] ? (
          <div key={key} className="assessment-section">
            <div className="assessment-section-label">{label}</div>
            <div className="assessment-section-body">{data[key]}</div>
          </div>
        ) : null
      )}
    </div>
  )
}

export default function PatientWorkspace({ patient, onSubmit }) {
  // Overlay data — shared between X-ray and R4 step controls
  const [heatmapB64,   setHeatmapB64]   = useState(null)
  const [bboxFindings, setBboxFindings] = useState([])
  const [bboxThinking, setBboxThinking] = useState('')

  // Overlay visibility toggles
  const [showHeatmap,  setShowHeatmap]  = useState(true)
  const [visibleBbox,  setVisibleBbox]  = useState([])  // bool[] per finding

  // Impression col state
  const [impression,   setImpression]   = useState('')
  const [submitted,    setSubmitted]    = useState(false)

  // Reset everything when patient changes
  useEffect(() => {
    setHeatmapB64(null)
    setBboxFindings([])
    setBboxThinking('')
    setShowHeatmap(true)
    setVisibleBbox([])
    setImpression('')
    setSubmitted(false)
  }, [patient?.subject_id])

  function handleHeatmapReady(heatmap_b64) {
    setHeatmapB64(heatmap_b64)
    setShowHeatmap(true)
  }

  function handleBboxReady(findings, thinking) {
    setBboxFindings(findings)
    setBboxThinking(thinking || '')
    setVisibleBbox(new Array(findings.length).fill(true))
  }

  function toggleBbox(idx) {
    setVisibleBbox(prev => prev.map((v, i) => i === idx ? !v : v))
  }

  function clearAllOverlays() {
    setShowHeatmap(false)
    setVisibleBbox(new Array(bboxFindings.length).fill(false))
  }

  function handleSubmit() {
    setSubmitted(true)
    setTimeout(() => onSubmit(patient.subject_id), 900)
  }

  const hasAnyOverlay = heatmapB64 || bboxFindings.length > 0
  const activeBboxItems = bboxFindings.filter((_, i) => visibleBbox[i])

  if (!patient) {
    return (
      <div className="workspace workspace--empty">
        <div className="detail-empty">
          <div className="detail-empty-icon">🩻</div>
          <div className="detail-empty-text">
            Select a patient from the queue<br />to view their X-ray and assessment
          </div>
        </div>
      </div>
    )
  }

  const urgency = patient.priority_score != null ? getUrgency(patient.priority_score) : 'routine'

  return (
    <motion.div
      className="workspace"
      key={patient.subject_id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
    >
      {/* ── Patient header ── */}
      <div className="workspace-header">
        <div className="workspace-header-left">
          <span className="detail-patient-id">P-{patient.subject_id}</span>
          <span className="detail-meta-chip">{patient.unit}</span>
          {patient.xray_date && (
            <span className="detail-meta-chip">{patient.xray_date.split(' ')[0]}</span>
          )}
          {patient.order_note && (
            <span className="workspace-order-note">{patient.order_note}</span>
          )}
        </div>
        {patient.priority_score != null && (
          <div className={`detail-score-inline ${urgency}`}>
            {patient.priority_score}
            <span style={{ fontSize: '12px', fontWeight: 400 }}>/10</span>
          </div>
        )}
      </div>

      {/* ── Shared X-ray ── */}
      <div className="workspace-xray-section">
        <div className="workspace-xray-wrapper">
          <img
            className="workspace-xray-img"
            src={`${API_BASE}/static/images/${patient.subject_id}.jpg`}
            alt={`CXR P-${patient.subject_id}`}
            onError={e => { e.target.style.display = 'none' }}
          />

          {/* Heatmap overlay */}
          <AnimatePresence>
            {heatmapB64 && showHeatmap && (
              <motion.img
                className="xray-heatmap"
                src={`data:image/png;base64,${heatmapB64}`}
                alt="Heatmap"
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.75 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
              />
            )}
          </AnimatePresence>

          {/* BBox SVG overlay */}
          {activeBboxItems.length > 0 && (
            <svg
              className="xray-bbox-svg"
              viewBox="0 0 1000 1000"
              xmlns="http://www.w3.org/2000/svg"
            >
              {activeBboxItems.map((item) => {
                const globalIdx = bboxFindings.indexOf(item)
                const [y0, x0, y1, x1] = item.box_2d
                const color = BBOX_COLORS[globalIdx % BBOX_COLORS.length]
                const label = `${item.label} (${item.prob.toFixed(2)})`
                const pillW = label.length * 10 + 8
                const pillY = Math.max(y0 - 32, 0)
                return (
                  <g key={item.label}>
                    <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0}
                      fill="none" stroke={color} strokeWidth="8" rx="4" />
                    <rect x={x0} y={pillY} width={pillW} height={28} fill={color} rx="4" />
                    <text x={x0 + 4} y={pillY + 20} fill="white" fontSize="18"
                      fontFamily="DM Sans, sans-serif" fontWeight="600">{label}</text>
                  </g>
                )
              })}
            </svg>
          )}
        </div>

        {/* Overlay toggle bar */}
        {hasAnyOverlay && (
          <div className="workspace-overlay-bar">
            {heatmapB64 && (
              <button
                className={`overlay-chip overlay-chip--heatmap ${showHeatmap ? 'overlay-chip--on' : ''}`}
                onClick={() => setShowHeatmap(v => !v)}
              >
                🌡 Heatmap
              </button>
            )}
            {bboxFindings.map((f, i) => (
              <button
                key={f.label}
                className={`overlay-chip ${visibleBbox[i] ? 'overlay-chip--on' : ''}`}
                style={visibleBbox[i]
                  ? { borderColor: BBOX_COLORS[i % BBOX_COLORS.length], color: BBOX_COLORS[i % BBOX_COLORS.length], background: `${BBOX_COLORS[i % BBOX_COLORS.length]}18` }
                  : { borderColor: '#dadce0', color: '#9aa0a6' }
                }
                onClick={() => toggleBbox(i)}
              >
                ● {f.label} <span className="overlay-chip-prob">{(f.prob * 100).toFixed(0)}%</span>
              </button>
            ))}
            <button className="overlay-chip overlay-chip--clear" onClick={clearAllOverlays}>
              ✕ Clear
            </button>
          </div>
        )}
      </div>

      {/* ── 3-col section ── */}
      <div className="workspace-cols">

        {/* Col 1 — Radiologist Impression */}
        <div className="workspace-col">
          <div className="workspace-col-inner">
            <div className="workspace-col-header">
              <span className="workspace-col-icon">👨‍⚕️</span>
              <span className="workspace-col-title">Impression</span>
              <MicButton
                onTranscript={text => setImpression(prev => prev ? prev + ' ' + text : text)}
                disabled={submitted}
              />
            </div>
            <div className="workspace-col-body">
              <textarea
                className="impression-textarea impression-textarea--workspace"
                placeholder="Type or dictate your radiological impression…"
                value={impression}
                onChange={e => setImpression(e.target.value)}
                disabled={submitted}
              />
              <div className="submit-row">
                <AnimatePresence mode="wait">
                  {submitted ? (
                    <motion.div key="ok" className="submit-confirmed"
                      initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                      </svg>
                      Submitted — removing from queue
                    </motion.div>
                  ) : (
                    <motion.button key="btn" className="btn-submit"
                      onClick={handleSubmit} disabled={!impression.trim()}
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      whileTap={{ scale: 0.97 }}
                    >
                      Submit &amp; Clear Queue
                    </motion.button>
                  )}
                </AnimatePresence>
                {!submitted && !impression.trim() && (
                  <span className="submit-hint">Add impression to submit</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Col 2 — MedGemma Assessment */}
        <div className="workspace-col">
          <div className="workspace-col-inner">
            <div className="workspace-col-header">
              <span className="workspace-col-icon">🤖</span>
              <span className="workspace-col-title">MedGemma Suggestion</span>
            </div>
            <div className="workspace-col-body">
              {patient.clinical_assessment
                ? <AssessmentBody data={patient.clinical_assessment} />
                : <span className="medgemma-empty">Assessment not yet available</span>
              }
            </div>
          </div>
        </div>

        {/* Col 3 — R4 Steps */}
        <div className="workspace-col workspace-col--r4">
          <div className="workspace-col-inner">
            <div className="workspace-col-header">
              <span className="workspace-col-icon">🔬</span>
              <span className="workspace-col-title">R4 Analysis</span>
              <span style={{ fontSize: '10px', color: '#9aa0a6', marginLeft: 'auto' }}>Agentic Validator</span>
            </div>
            <R4Panel
              patient={patient}
              onHeatmapReady={handleHeatmapReady}
              onBboxReady={handleBboxReady}
              bboxThinking={bboxThinking}
            />
          </div>
        </div>

      </div>
    </motion.div>
  )
}
