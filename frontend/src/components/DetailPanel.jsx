import { motion, AnimatePresence } from 'framer-motion'
import { useState, useEffect } from 'react'
import MicButton from './MicButton'

const API_BASE = 'http://localhost:8000'

// Render the structured assessment dict returned by the backend
function AssessmentBody({ data }) {
  // Fallback: backend may still return a plain string (old cache / mock)
  if (typeof data === 'string') {
    return <p style={{ whiteSpace: 'pre-wrap' }}>{data}</p>
  }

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

function getUrgency(score) {
  if (score >= 8) return 'stat'
  if (score >= 5) return 'urgent'
  return 'routine'
}

export default function DetailPanel({ patient, onSubmit }) {
  const [impression, setImpression] = useState('')
  const [submitted, setSubmitted] = useState(false)

  // Reset when patient changes
  useEffect(() => {
    setImpression('')
    setSubmitted(false)
  }, [patient?.subject_id])

  if (!patient) {
    return (
      <div className="detail-panel">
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

  function handleSubmit() {
    setSubmitted(true)
    // Brief confirmation delay before popping the queue card
    setTimeout(() => onSubmit(patient.subject_id), 900)
  }

  return (
    <div className="detail-panel">
      <motion.div
        className="detail-content"
        key={patient.subject_id}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      >
        {/* Patient header */}
        <div className="detail-patient-header">
          <div className="detail-patient-id">P-{patient.subject_id}</div>
          <div className="detail-meta-row">
            <span className="detail-meta-chip">{patient.unit}</span>
            {patient.xray_date && (
              <span className="detail-meta-chip">{patient.xray_date.split(' ')[0]}</span>
            )}
          </div>
          {patient.priority_score != null && (
            <div className="detail-score-block">
              <div className="detail-score-label">Priority</div>
              <div className={`detail-score-num ${urgency}`}>
                {patient.priority_score}
                <span style={{ fontSize: '16px', fontWeight: 500, color: 'var(--color-on-surface-variant)' }}>/10</span>
              </div>
            </div>
          )}
        </div>

        {/* Order note */}
        {patient.order_note && (
          <div className="detail-order-card">
            <div className="detail-order-label">Order Note</div>
            <div className="detail-order-text">{patient.order_note}</div>
          </div>
        )}

        {/* CXR Image */}
        <div className="detail-xray-card">
          <img
            src={`${API_BASE}/static/images/${patient.subject_id}.jpg`}
            alt={`Chest X-ray for patient ${patient.subject_id}`}
            onError={e => {
              e.target.style.display = 'none'
              e.target.nextSibling.style.display = 'flex'
            }}
          />
          <div style={{
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            height: '200px',
            color: '#666',
            fontSize: '13px',
            background: '#111',
          }}>
            Image not available
          </div>
        </div>

        {/* Two-column: Doctor impression + MedGemma */}
        <div className="assessment-columns">
          {/* Left — doctor writes */}
          <div className="assessment-col">
            <div className="assessment-col-header">
              <span className="assessment-col-icon">👨‍⚕️</span>
              <span className="assessment-col-title">Radiologist Impression</span>
              <MicButton
                onTranscript={text => setImpression(prev => prev ? prev + ' ' + text : text)}
                disabled={submitted}
              />
            </div>
            <textarea
              className="impression-textarea"
              placeholder="Type or dictate your radiological impression…&#10;&#10;e.g. Findings, conclusions, recommended follow-up"
              value={impression}
              onChange={e => setImpression(e.target.value)}
              disabled={submitted}
            />
          </div>

          {/* Right — MedGemma suggestion */}
          <div className="assessment-col">
            <div className="assessment-col-header">
              <span className="assessment-col-icon">🤖</span>
              <span className="assessment-col-title">MedGemma Suggestion</span>
            </div>
            <div className="medgemma-text">
              {patient.clinical_assessment
                ? <AssessmentBody data={patient.clinical_assessment} />
                : <span className="medgemma-empty">Assessment not yet available</span>
              }
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="submit-row">
          <AnimatePresence mode="wait">
            {submitted ? (
              <motion.div
                key="confirmed"
                className="submit-confirmed"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                </svg>
                Report submitted — removing from queue
              </motion.div>
            ) : (
              <motion.button
                key="btn"
                className="btn-submit"
                onClick={handleSubmit}
                disabled={!impression.trim()}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                whileTap={{ scale: 0.97 }}
              >
                Submit Report &amp; Clear Queue
              </motion.button>
            )}
          </AnimatePresence>
          {!submitted && !impression.trim() && (
            <span className="submit-hint">Add your impression to submit</span>
          )}
        </div>
      </motion.div>
    </div>
  )
}
