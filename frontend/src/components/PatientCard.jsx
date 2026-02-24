import { motion, useSpring, useTransform } from 'framer-motion'
import { useEffect, useRef } from 'react'

function getUrgency(score) {
  if (score >= 8) return 'stat'
  if (score >= 5) return 'urgent'
  return 'routine'
}

function getLabel(score) {
  if (score >= 8) return 'STAT'
  if (score >= 5) return 'URGENT'
  return 'ROUTINE'
}

function AnimatedScore({ target, urgency }) {
  const spring = useSpring(0, { stiffness: 60, damping: 15 })
  const display = useTransform(spring, v => Math.round(v))
  const prevTarget = useRef(null)

  useEffect(() => {
    if (target !== null && target !== prevTarget.current) {
      spring.set(target)
      prevTarget.current = target
    }
  }, [target, spring])

  return (
    <span className={`score-display ${urgency}`}>
      <motion.span>{display}</motion.span>
    </span>
  )
}

// Shimmer skeleton — shown while this patient is waiting to be processed
function PendingCard({ patient, rank }) {
  return (
    <div className="patient-card card-pending">
      <div className="card-top">
        <span className="card-rank card-rank-dim">#{rank}</span>
        <span className="card-id card-id-dim">P-{patient.subject_id}</span>
        <div className="pending-score-wrap">
          <div className="analyzing-bar score-bar" />
        </div>
      </div>
      <div className="card-meta" style={{ gap: 6 }}>
        <span className="card-unit">{patient.unit}</span>
        <div className="analyzing-bar note-bar" />
      </div>
    </div>
  )
}

export default function PatientCard({ patient, rank, isSelected, onClick, isPending }) {
  if (isPending) return <PendingCard patient={patient} rank={rank} />

  const urgency = getUrgency(patient.priority_score)
  const label = getLabel(patient.priority_score)

  return (
    <motion.div
      className={`patient-card${isSelected ? ' selected' : ''}`}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onClick()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <div className="card-top">
        <span className="card-rank">#{rank}</span>
        <span className="card-id">P-{patient.subject_id}</span>
        <div className="card-score-wrap">
          <span className={`urgency-badge ${urgency}`}>{label}</span>
          <AnimatedScore target={patient.priority_score} urgency={urgency} />
          <span className="score-denom">/10</span>
        </div>
      </div>
      <div className="card-meta">
        <span className="card-unit">{patient.unit}</span>
        <span className="card-note">{patient.order_note}</span>
      </div>
    </motion.div>
  )
}
