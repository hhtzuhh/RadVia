import { useState } from 'react'
import Header from './components/Header'
import QueuePanel from './components/QueuePanel'
import DetailPanel from './components/DetailPanel'
import R4Panel from './components/R4Panel'
import ChatDrawer from './components/ChatDrawer'
import './styles/index.css'

const API_BASE = 'http://localhost:8000'

// Set to false when Vertex AI endpoint is redeployed
const MOCK_MODE = false

// How many patients to send per API call
const BATCH_SIZE = 2

// Real patients — valid subject_ids, hadm_ids, and CXR scores in demo_scores.json
const REAL_PATIENTS = [
  { subject_id: 10813665, hadm_id: 26936609, xray_date: '2174-08-08 23:59:59', unit: 'ER',             order_note: 'Pt c/o acute sharp chest pain worse on inspiration.' },
  { subject_id: 11911807, hadm_id: 25160922, xray_date: '2192-05-04 23:59:59', unit: 'Outpatient',     order_note: 'Routine pre-operative chest radiograph per protocol.' },
  { subject_id: 17179313, hadm_id: 25688274, xray_date: '2113-01-26 23:59:59', unit: 'General Ward',   order_note: 'Pt with known liver disease, worsening dyspnea and right-sided chest discomfort.' },
  { subject_id: 17260170, hadm_id: 23745512, xray_date: '2175-03-02 23:59:59', unit: 'General Ward',   order_note: 'Pt admitted with fever, productive cough, and respiratory symptoms.' },
  { subject_id: 12712435, hadm_id: 24906845, xray_date: '2180-06-15 23:59:59', unit: 'Emergency Room', order_note: 'Pt arrived with acute SOB and O2 sat low on room air.' },
]

// Mock-only extras — fabricated IDs, only used when MOCK_MODE = true
const MOCK_EXTRA_PATIENTS = [
  { subject_id: 10813666, hadm_id: 26936609, xray_date: '2174-08-09 23:59:59', unit: 'ER',             order_note: 'Pt c/o sudden onset pleuritic chest pain, diaphoretic on arrival.' },
  { subject_id: 11911808, hadm_id: 25160922, xray_date: '2192-05-05 23:59:59', unit: 'Outpatient',     order_note: 'Pre-op CXR required; pt reports mild exertional dyspnea.' },
  { subject_id: 17179314, hadm_id: 25688274, xray_date: '2113-01-27 23:59:59', unit: 'General Ward',   order_note: 'Cirrhotic pt, new right-sided chest dullness on exam.' },
  { subject_id: 17260171, hadm_id: 23745512, xray_date: '2175-03-03 23:59:59', unit: 'General Ward',   order_note: 'Fever persisting day 3, O2 requirement increasing overnight.' },
  { subject_id: 12712436, hadm_id: 24906845, xray_date: '2180-06-16 23:59:59', unit: 'Emergency Room', order_note: 'Pt with h/o COPD presenting with increased sputum production.' },
]

const DEMO_PATIENTS = MOCK_MODE ? [...REAL_PATIENTS, ...MOCK_EXTRA_PATIENTS] : REAL_PATIENTS

// subject_id → { priority_score, clinical_assessment }
// clinical_assessment is now a structured dict matching backend parse_response output
const MOCK_RESULTS_MAP = {
  10813665: {
    priority_score: 8,
    clinical_assessment: {
      assessment:     'Acute chest pain with high CXR probability of pulmonary edema (0.66) and lung opacity (0.55). Elevated lactate (2.1), INR (2.6), WBC (14.5 K/uL), and acute kidney injury (Cr 2.1, BUN 105) are concerning for sepsis or severe systemic illness. Tachycardia (101 bpm), tachypnea (15), and borderline O2 sat (94%) support a serious cardiopulmonary process.',
      key_findings:   'Pulmonary edema, Lung opacity, Elevated lactate, Acute kidney injury, Tachycardia',
      rationale:      'Combination of acute chest pain, high-risk CXR findings, metabolic derangement, and abnormal vitals places this patient at immediate risk. Potential acute heart failure, pneumonia, or sepsis requires urgent radiological review.',
      recommendation: 'Prioritize read immediately. Focus on cardiomegaly, interstitial edema pattern, and consolidation. Correlate with bedside echo if available.',
    },
  },
  11911807: {
    priority_score: 7,
    clinical_assessment: {
      assessment:     'DIRECT EMER admission for pre-operative CXR with concurrent AKI evidenced by significant drops in calcium, albumin, hemoglobin, and hematocrit. Metabolic acidosis following acute respiratory alkalosis, with declining potassium. Hemodynamically stable at present (HR 59, BP 148/80).',
      key_findings:   'Acute kidney injury, Metabolic acidosis, Respiratory alkalosis, Hypokalemia, Elevated LDH',
      rationale:      'Despite stable vitals, the combination of AKI, metabolic acidosis, and electrolyte instability raises concern for sepsis, PE, or severe cardiac dysfunction underlying the pre-op presentation.',
      recommendation: 'Look for signs of pulmonary edema, pleural effusion, or consolidation that may explain the metabolic picture. Urgent correlation with clinical team recommended.',
    },
  },
  17179313: {
    priority_score: 7,
    clinical_assessment: {
      assessment:     'Known liver disease patient with worsening dyspnea and right-sided chest discomfort. CXR classifier shows high probability of pleural effusion (0.85). Labs reveal worsening hepatic function (elevated Alk Phos, AST), acute anemia (low Hgb, Hct, RBC), and electrolyte disturbances. INR elevated.',
      key_findings:   'Pleural effusion (0.85), Worsening liver function, Acute anemia, Hyponatremia, Elevated INR',
      rationale:      'High-probability pleural effusion with active dyspnea and chest discomfort in a cirrhotic patient is potentially life-threatening. Acute anemia and coagulopathy add urgency.',
      recommendation: 'Assess effusion size, laterality, and any mediastinal shift. Evaluate for hepatic hydrothorax vs. empyema. Findings will directly guide drainage decision.',
    },
  },
  17260170: {
    priority_score: 6,
    clinical_assessment: {
      assessment:     'Fever with productive cough and increasing O2 requirement over 3 days. CXR shows pleural effusion, atelectasis, cardiomegaly, and lung opacity. Tachycardic (HR 118), tachypneic (RR 16), SpO2 96%. Elevated WBC (11.2 K/uL) and CRP consistent with active infection.',
      key_findings:   'Pleural effusion, Atelectasis, Lung opacity, Tachycardia, Elevated WBC',
      rationale:      'Active pneumonia with parapneumonic effusion and borderline oxygenation requires prompt review. Patient maintaining stability but trajectory suggests potential deterioration.',
      recommendation: 'Characterize effusion and consolidation distribution. Assess for loculation suggesting empyema. Findings will guide antibiotic escalation and interventional decision.',
    },
  },
  12712435: {
    priority_score: 3,
    clinical_assessment: {
      assessment:     'Routine pre-operative chest radiograph in a clinically stable patient. No acute symptoms reported. CXR classifier shows no significant findings — low probabilities for consolidation (0.08), effusion (0.11), and edema (0.06). Vital signs and laboratory values within normal limits.',
      key_findings:   'No significant CXR findings, Stable vitals, Normal labs',
      rationale:      'No acute clinical concern. Routine pre-operative indication with reassuring classifier scores.',
      recommendation: 'Standard read in queue order. Confirm absence of incidental findings that may affect surgical planning.',
    },
  },
}

// Duplicate IDs share the same mock result as their original
MOCK_RESULTS_MAP[10813666] = { ...MOCK_RESULTS_MAP[10813665], priority_score: 9 }
MOCK_RESULTS_MAP[11911808] = { ...MOCK_RESULTS_MAP[11911807], priority_score: 6 }
MOCK_RESULTS_MAP[17179314] = { ...MOCK_RESULTS_MAP[17179313], priority_score: 8 }
MOCK_RESULTS_MAP[17260171] = { ...MOCK_RESULTS_MAP[17260170], priority_score: 5 }
MOCK_RESULTS_MAP[12712436] = { ...MOCK_RESULTS_MAP[12712435], priority_score: 4 }

// Sort: scored patients by score desc, pending patients preserved at bottom
function sortPatients(patients) {
  const scored = patients
    .filter(p => p.priority_score !== null)
    .sort((a, b) => b.priority_score - a.priority_score)
  const pending = patients.filter(p => p.priority_score === null)
  return [...scored, ...pending]
}

// Split array into chunks of size n
function chunk(arr, n) {
  const chunks = []
  for (let i = 0; i < arr.length; i += n) chunks.push(arr.slice(i, i + n))
  return chunks
}

async function processBatch(batch) {
  if (MOCK_MODE) {
    await new Promise(resolve => setTimeout(resolve, 1600))
    return batch.map(p => ({ subject_id: p.subject_id, ...MOCK_RESULTS_MAP[p.subject_id] }))
  }

  const response = await fetch(`${API_BASE}/analyze/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

export default function App() {
  const [displayedPatients, setDisplayedPatients] = useState([])
  const [selectedPatient, setSelectedPatient] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [batchProgress, setBatchProgress] = useState(0)
  const [totalBatches, setTotalBatches] = useState(0)
  const [chatOpen, setChatOpen] = useState(false)


  function handleSubmit(subjectId) {
    // Use functional updater so we always write against latest state,
    // even if a batch resolved concurrently
    setDisplayedPatients(prev => prev.filter(p => p.subject_id !== subjectId))
    // Navigate to next highest priority — read current displayedPatients
    // (safe: submit is user-initiated, state is current at click time)
    const remaining = displayedPatients.filter(p => p.subject_id !== subjectId)
    const next = remaining.find(p => p.priority_score !== null) ?? null
    setSelectedPatient(next)
  }

  async function handleProcess() {
    if (isLoading) return
    setIsLoading(true)
    setBatchProgress(0)
    setSelectedPatient(null)

    const batches = chunk(DEMO_PATIENTS, BATCH_SIZE)
    setTotalBatches(batches.length)

    // All patients start as pending
    setDisplayedPatients(DEMO_PATIENTS.map(p => ({ ...p, priority_score: null })))

    try {
      for (const batch of batches) {
        const results = await processBatch(batch)

        // Functional updater: `prev` is always the latest state, including
        // any concurrent submits — no stale local variable, no race condition
        setDisplayedPatients(prev => {
          const updated = prev.map(p => {
            const r = results.find(r => r.subject_id === p.subject_id)
            return r ? { ...p, ...r } : p
          })
          return sortPatients(updated)
        })

        setBatchProgress(prev => prev + 1)
      }
    } catch (err) {
      console.error('Batch processing error:', err)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <Header onChatOpen={() => setChatOpen(true)} />
      <div className="main-layout">
        <QueuePanel
          patients={displayedPatients}
          selectedId={selectedPatient?.subject_id}
          onSelect={setSelectedPatient}
          onProcess={handleProcess}
          isLoading={isLoading}
          batchProgress={batchProgress}
          totalBatches={totalBatches}
          totalCount={DEMO_PATIENTS.length}
          batchSize={BATCH_SIZE}
        />
        <DetailPanel patient={selectedPatient} onSubmit={handleSubmit} />
        <R4Panel patient={selectedPatient} />
      </div>
      <ChatDrawer
        isOpen={chatOpen}
        onOpen={() => setChatOpen(true)}
        onClose={() => setChatOpen(false)}
        selectedPatient={selectedPatient}
      />
    </>
  )
}
