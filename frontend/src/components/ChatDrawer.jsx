import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const MIN_WIDTH = 280
const MAX_WIDTH = 720
const DEFAULT_WIDTH = 360

const WELCOME = {
  role: 'assistant',
  text: "Hi — I'm RadVia Assistant powered by MedGemma. I can answer questions about any patient in the queue, pull lab results from BigQuery, or explain priority scores. How can I help?",
}

export default function ChatDrawer({ isOpen, onClose, onOpen, selectedPatient }) {
  const [messages, setMessages] = useState([WELCOME])
  const [input, setInput] = useState('')
  const [isThinking, setIsThinking] = useState(false)
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const isDragging = useRef(false)
  const startX = useRef(0)
  const startWidth = useRef(DEFAULT_WIDTH)

  const onDragStart = useCallback(e => {
    isDragging.current = true
    startX.current = e.clientX
    startWidth.current = width
    document.body.style.cursor = 'ew-resize'
    document.body.style.userSelect = 'none'
  }, [width])

  useEffect(() => {
    function onMove(e) {
      if (!isDragging.current) return
      const delta = startX.current - e.clientX
      const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth.current + delta))
      setWidth(next)
    }
    function onUp() {
      if (!isDragging.current) return
      isDragging.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isThinking])

  async function handleSend() {
    const text = input.trim()
    if (!text || isThinking) return
    setInput('')
    setMessages(prev => [...prev, { role: 'user', text }])
    setIsThinking(true)

    // Placeholder — will wire to backend
    setTimeout(() => {
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: '(Backend not connected yet — coming soon)',
      }])
      setIsThinking(false)
    }, 800)
  }

  function handleKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <>
    {/* Persistent pill — always visible, toggles drawer */}
    <div
      className={`chat-pill-tab ${isOpen ? 'chat-pill-tab--open' : ''}`}
      style={isOpen ? { right: width } : {}}
      onMouseDown={isOpen ? onDragStart : undefined}
      onClick={isOpen ? undefined : onOpen}
      title={isOpen ? 'Drag to resize' : 'Open Assistant'}
    >
      <span className="chat-pill-line" />
      <span className="chat-pill-line" />
    </div>

    <AnimatePresence>
      {isOpen && (
        <>
          {/* Drawer */}
          <motion.div
            className="chat-drawer"
            style={{ width }}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
          >
            {/* Header */}
            <div className="chat-header">
              <div className="chat-header-brand">
                <span className="chat-header-icon">🤖</span>
                <div>
                  <div className="chat-header-title">RadVia Assistant</div>
                  <div className="chat-header-sub">MedGemma · BigQuery</div>
                </div>
              </div>
              {selectedPatient && (
                <span className="chat-context-chip">
                  P-{selectedPatient.subject_id}
                </span>
              )}
              <button className="chat-close-btn" onClick={onClose} title="Close">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
                </svg>
              </button>
            </div>

            {/* Messages */}
            <div className="chat-messages">
              {messages.map((msg, i) => (
                <div key={i} className={`chat-msg chat-msg--${msg.role}`}>
                  {msg.role === 'assistant' && (
                    <div className="chat-msg-avatar">🤖</div>
                  )}
                  <div className="chat-msg-bubble">{msg.text}</div>
                </div>
              ))}

              {isThinking && (
                <div className="chat-msg chat-msg--assistant">
                  <div className="chat-msg-avatar">🤖</div>
                  <div className="chat-msg-bubble chat-thinking">
                    <span /><span /><span />
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* Suggestions */}
            {messages.length === 1 && selectedPatient && (
              <div className="chat-suggestions">
                {[
                  `Why is P-${selectedPatient.subject_id} scored ${selectedPatient.priority_score ?? '?'}?`,
                  `Show labs for P-${selectedPatient.subject_id}`,
                  'What are the top CXR findings?',
                ].map(s => (
                  <button key={s} className="chat-suggestion-chip" onClick={() => {
                    setInput(s)
                    inputRef.current?.focus()
                  }}>
                    {s}
                  </button>
                ))}
              </div>
            )}

            {/* Input */}
            <div className="chat-input-row">
              <textarea
                ref={inputRef}
                className="chat-input"
                placeholder="Ask about a patient, labs, priority…"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKey}
                rows={1}
              />
              <button
                className="chat-send-btn"
                onClick={handleSend}
                disabled={!input.trim() || isThinking}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                </svg>
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
    </>
  )
}
