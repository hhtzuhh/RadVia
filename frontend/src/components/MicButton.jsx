import { useState, useRef } from 'react'

const API_BASE = 'http://localhost:8000'
const TARGET_SAMPLE_RATE = 16000

function encodeWAV(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const write = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)         // PCM
  view.setUint16(22, 1, true)         // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    offset += 2
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

export default function MicButton({ onTranscript, disabled }) {
  const [state, setState] = useState('idle') // idle | recording | transcribing
  const streamRef = useRef(null)
  const ctxRef = useRef(null)
  const samplesRef = useRef([])
  const processorRef = useRef(null)

  async function startRecording() {
    samplesRef.current = []
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    streamRef.current = stream

    const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE })
    ctxRef.current = ctx

    const source = ctx.createMediaStreamSource(stream)
    // ScriptProcessor is deprecated but universally supported — fine for demo
    const processor = ctx.createScriptProcessor(4096, 1, 1)
    processorRef.current = processor

    processor.onaudioprocess = e => {
      const chunk = e.inputBuffer.getChannelData(0)
      samplesRef.current.push(new Float32Array(chunk))
    }

    source.connect(processor)
    processor.connect(ctx.destination)
    setState('recording')
  }

  async function stopRecording() {
    setState('transcribing')

    processorRef.current?.disconnect()
    streamRef.current?.getTracks().forEach(t => t.stop())
    ctxRef.current?.close()

    // Flatten collected chunks
    const total = samplesRef.current.reduce((acc, c) => acc + c.length, 0)
    const merged = new Float32Array(total)
    let offset = 0
    for (const chunk of samplesRef.current) {
      merged.set(chunk, offset)
      offset += chunk.length
    }

    const wav = encodeWAV(merged, TARGET_SAMPLE_RATE)
    const form = new FormData()
    form.append('audio', wav, 'recording.wav')

    try {
      const res = await fetch(`${API_BASE}/transcribe`, { method: 'POST', body: form })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const { text } = await res.json()
      onTranscript(text)
    } catch (err) {
      console.error('Transcription failed:', err)
    } finally {
      setState('idle')
    }
  }

  function handleClick() {
    if (state === 'idle') startRecording()
    else if (state === 'recording') stopRecording()
  }

  const label = state === 'recording' ? 'Stop' : state === 'transcribing' ? '…' : 'Dictate'
  const title = state === 'idle' ? 'Start dictation' : state === 'recording' ? 'Stop recording' : 'Transcribing…'

  return (
    <button
      className={`mic-btn mic-btn--${state}`}
      onClick={handleClick}
      disabled={disabled || state === 'transcribing'}
      title={title}
      type="button"
    >
      {state === 'transcribing' ? (
        <span className="spinner spinner--dark" />
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
        </svg>
      )}
      {label}
      {state === 'recording' && <span className="mic-pulse" />}
    </button>
  )
}
