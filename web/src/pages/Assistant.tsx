import { useEffect, useRef, useState } from 'react'
import { Bot, CornerDownLeft, Database, Info, Lightbulb, ListChecks, Loader2, Sparkles, UserRound } from 'lucide-react'
import { api } from '../lib/api'
import { Badge, Callout, Card, PageHeader } from '../components/ui'
import { useApp } from '../context/AppContext'
import type { Analysis } from '../lib/types'

interface AssistantResponse {
  question: string
  answer: string
  intent: string
  observations: string[]
  recommendations: string[]
  sources: { type: string; count: number; description: string }[]
  confidence_note: string
  data_mode: string
  generated_at: string
}

interface Message { role: 'user' | 'assistant'; text?: string; response?: AssistantResponse }

const INTENT_LABEL: Record<string, string> = {
  risk_ranking: 'Risk ranking',
  explain_machine: 'Factor explanation',
  overdue_maintenance: 'Overdue work',
  abnormal_readings: 'Abnormal readings',
  fleet_summary: 'Fleet summary',
  cost_summary: 'Cost summary',
  open_alerts: 'Active alerts',
  recommendation: 'Maintenance recommendation',
  fallback_overview: 'Overview',
  empty_fleet: 'No fleet',
  explain_missing_target: 'Missing target',
}

export default function Assistant() {
  const { mode } = useApp()
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      response: {
        question: '',
        answer: 'I answer from stored platform records. Ask about fleet risk, why a specific machine scores as it does, abnormal channels, overdue work, recorded cost or active alerts. I separate observations from recommendations, and I will tell you when a value is not available instead of inventing one.',
        intent: 'fallback_overview',
        observations: [],
        recommendations: [],
        sources: [],
        confidence_note: 'Deterministic query layer over the MANTIS database. No free-form generation.',
        data_mode: mode,
        generated_at: new Date().toISOString(),
      },
    },
  ])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.get<string[]>('/assistant/suggestions').then(setSuggestions).catch(() => setSuggestions([]))
  }, [])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  async function ask(question: string) {
    const text = question.trim()
    if (!text || busy) return
    setMessages((prev) => [...prev, { role: 'user', text }])
    setInput('')
    setBusy(true)
    setError(null)
    try {
      const response = await api.post<AssistantResponse>('/assistant/query', { question: text })
      setMessages((prev) => [...prev, { role: 'assistant', response }])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The assistant could not answer')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <PageHeader
        eyebrow="Grounded maintenance assistant"
        title="Ask the fleet"
        subtitle="A deterministic retrieval layer over machine analyses, alerts, work orders and cost records. Observations and recommendations are returned separately and cite their source."
        actions={<Badge tone="cyan" dot>no invented readings</Badge>}
      />

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card pad={false} className="flex h-[620px] flex-col">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan/15 text-cyan"><Bot size={15} /></span>
              <div>
                <p className="text-[12.5px] font-medium">MANTIS assistant</p>
                <p className="text-[10px] text-muted">data-grounded · {mode === 'demo' ? 'simulated fleet' : 'live telemetry'}</p>
              </div>
            </div>
            <Badge tone="muted"><Database size={11} /> platform records</Badge>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.map((message, index) => (
              <div key={index} className={message.role === 'user' ? 'flex justify-end' : 'flex gap-2.5'}>
                {message.role === 'assistant' && (
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-cyan/25 bg-cyan/10 text-cyan">
                    <Bot size={13} />
                  </span>
                )}
                {message.role === 'user' ? (
                  <div className="max-w-[85%] rounded-xl rounded-br-sm bg-brand px-3.5 py-2.5 text-[13px] text-white">
                    {message.text}
                  </div>
                ) : (
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="rounded-xl rounded-tl-sm border border-line bg-raised/40 px-3.5 py-2.5">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="cyan">{INTENT_LABEL[message.response?.intent ?? ''] ?? message.response?.intent}</Badge>
                        {message.response?.data_mode && <Badge tone="muted">{message.response.data_mode}</Badge>}
                      </div>
                      <p className="text-[13px] leading-relaxed">{message.response?.answer}</p>

                      {!!message.response?.observations.length && (
                        <div className="mt-3">
                          <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                            <ListChecks size={11} /> Observations from stored data
                          </p>
                          <ul className="space-y-1">
                            {message.response.observations.map((item, itemIndex) => (
                              <li key={`${itemIndex}-${item.slice(0, 24)}`} className="flex gap-2 text-[12px] leading-relaxed text-muted">
                                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan" />{item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {!!message.response?.recommendations.length && (
                        <div className="mt-3 border-t border-line pt-2.5">
                          <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-warn">
                            <Lightbulb size={11} /> Recommendations (advice, not observation)
                          </p>
                          <ul className="space-y-1">
                            {message.response.recommendations.map((item, itemIndex) => (
                              <li key={`${itemIndex}-${item.slice(0, 24)}`} className="flex gap-2 text-[12px] leading-relaxed text-muted">
                                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warn" />{item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    {!!message.response?.sources.length && (
                      <div className="flex flex-wrap gap-1.5">
                        {message.response.sources.map((source) => (
                          <Badge key={`${source.type}-${source.description}`} tone="muted">
                            <Database size={10} /> {source.description} · {source.count}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <p className="text-[10px] leading-relaxed text-muted">{message.response?.confidence_note}</p>
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="flex items-center gap-2 text-[12px] text-muted">
                <Loader2 size={14} className="animate-spin" /> Querying platform records…
              </div>
            )}
            {error && <Callout tone="crit">{error}</Callout>}
            <div ref={bottom} />
          </div>

          <div className="border-t border-line p-3">
            <form onSubmit={(e) => { e.preventDefault(); void ask(input) }} className="flex items-end gap-2">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(input) }
                }}
                placeholder="e.g. Why is EEG-KLT-PRS-006 at high risk?"
                className="input min-h-[42px] resize-none"
              />
              <button type="submit" className="btn-primary h-[42px]" disabled={busy || !input.trim()}>
                <CornerDownLeft size={14} /> Ask
              </button>
            </form>
            <p className="mt-1.5 text-[10px] text-muted">
              The assistant cannot modify data, and will not state a sensor value that is not in the database.
            </p>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <p className="label mb-2 flex items-center gap-1.5"><Sparkles size={12} /> Suggested questions</p>
            <div className="space-y-1.5">
              {(suggestions.length ? suggestions : [
                'Which machines currently have the highest failure risk?',
                'Which machines have overdue maintenance?',
                'What sensor readings are abnormal right now?',
                'Summarise the equipment health of our factories.',
              ]).map((question) => (
                <button key={question} onClick={() => void ask(question)} disabled={busy}
                  className="w-full rounded-lg border border-line bg-raised/30 px-3 py-2 text-left text-[12px] leading-snug text-muted transition-colors hover:border-cyan/30 hover:text-ink">
                  {question}
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <p className="label mb-2">How it answers</p>
            <ul className="space-y-2 text-[11.5px] leading-relaxed text-muted">
              <li className="flex gap-2"><Info size={13} className="mt-0.5 shrink-0 text-brand" />Intent is classified, then a deterministic query fetches the records.</li>
              <li className="flex gap-2"><Info size={13} className="mt-0.5 shrink-0 text-brand" />Machine-level answers re-run the model on the stored window at request time.</li>
              <li className="flex gap-2"><Info size={13} className="mt-0.5 shrink-0 text-brand" />Observations (facts) and recommendations (advice) are separate fields.</li>
              <li className="flex gap-2"><Info size={13} className="mt-0.5 shrink-0 text-brand" />No free-form generation, so no hallucinated sensor values.</li>
            </ul>
          </Card>

          <Card className="border-warn/25 bg-warn/5">
            <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-warn"><UserRound size={13} /> Engineering authority</p>
            <p className="text-[11.5px] leading-relaxed text-muted">
              The assistant supports triage. It does not replace a qualified maintenance engineer's inspection,
              and it cannot confirm a failure from condition data alone.
            </p>
          </Card>
        </div>
      </div>
    </div>
  )
}
