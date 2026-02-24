export default function Header({ onChatOpen }) {
  return (
    <header className="header">
      <div className="header-brand">
        <div className="header-dot" />
        <span className="header-title">RadVia</span>
        <span className="header-subtitle">AI-Powered Radiology Triage</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="header-badge">GCP · MedGemma</span>
        <button className="chat-open-btn" onClick={onChatOpen} title="Open Assistant">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 12H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z"/>
          </svg>
          Assistant
        </button>
      </div>
    </header>
  )
}
