export default function WorkflowInfo({ totalCount, batchSize, batchProgress, totalBatches }) {
  const steps = [
    { icon: '🗄️', label: 'MIMIC-IV NPP', detail: 'Notes & structured data' },
    { icon: '⚡', label: 'BigQuery', detail: 'Labs · Vitals · Microbio' },
    { icon: '🤖', label: 'MedGemma', detail: 'Vertex AI inference' },
    { icon: '📊', label: 'Priority Score', detail: '1–10 triage rank' },
  ]

  return (
    <div className="workflow-info">
      <div className="workflow-title">MIMIC-IV Workflow</div>

      <div className="workflow-pipeline">
        {steps.map((s, i) => (
          <div key={s.label} className="workflow-step">
            <div className="workflow-step-icon">{s.icon}</div>
            <div className="workflow-step-label">{s.label}</div>
            <div className="workflow-step-detail">{s.detail}</div>
            {i < steps.length - 1 && <div className="workflow-arrow">→</div>}
          </div>
        ))}
      </div>

      <div className="workflow-stats">
        <div className="workflow-stat">
          <span className="workflow-stat-num">{totalCount}</span>
          <span className="workflow-stat-label">studies queued</span>
        </div>
        <div className="workflow-stat-divider" />
        <div className="workflow-stat">
          <span className="workflow-stat-num">{batchSize}</span>
          <span className="workflow-stat-label">per batch</span>
        </div>
        {batchProgress > 0 && (
          <>
            <div className="workflow-stat-divider" />
            <div className="workflow-stat">
              <span className="workflow-stat-num">{batchProgress}/{totalBatches}</span>
              <span className="workflow-stat-label">batches done</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
