import { motion, AnimatePresence, LayoutGroup } from 'framer-motion'
import PatientCard from './PatientCard'
import WorkflowInfo from './WorkflowInfo'

export default function QueuePanel({
  patients,
  selectedId,
  onSelect,
  onProcess,
  isLoading,
  batchProgress,
  totalBatches,
  totalCount,
  batchSize,
}) {
  const buttonLabel = isLoading
    ? totalBatches > 0
      ? `Batch ${batchProgress + 1}/${totalBatches}…`
      : 'Analyzing…'
    : 'Process Queue'

  return (
    <div className="queue-panel">
      {/* Workflow info */}
      <WorkflowInfo
        totalCount={totalCount}
        batchSize={batchSize}
        batchProgress={batchProgress}
        totalBatches={totalBatches}
      />

      {/* Queue section */}
      <div className="queue-section-header">
        <div className="queue-title">Priority Queue</div>
        <button className="btn-process" onClick={onProcess} disabled={isLoading}>
          {isLoading ? (
            <>
              <span className="spinner" />
              {buttonLabel}
            </>
          ) : (
            <>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              Process Queue
            </>
          )}
        </button>
      </div>

      <div className="card-list">
        <LayoutGroup>
          <AnimatePresence>
            {patients.map((patient, index) => (
              <motion.div
                key={patient.subject_id}
                layout
                initial={{ opacity: 0, x: -40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -40 }}
                transition={{
                  layout: { duration: 0.4, ease: [0.4, 0, 0.2, 1] },
                  opacity: { duration: 0.25, delay: isLoading ? index * 0.1 : 0 },
                  x: { duration: 0.3, delay: isLoading ? index * 0.1 : 0 },
                }}
              >
                <PatientCard
                  patient={patient}
                  rank={index + 1}
                  isSelected={patient.subject_id === selectedId}
                  onClick={() => patient.priority_score != null && onSelect(patient)}
                  isPending={patient.priority_score === null}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </LayoutGroup>
      </div>
    </div>
  )
}
