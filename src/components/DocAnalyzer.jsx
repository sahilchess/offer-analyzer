import { useRef, useState } from 'react'
import { analyzeDocumentText, evaluateWithAI, extractPdfText } from '../lib/docAnalyzer.js'
import { grade } from '../lib/analyzers.js'

const SEV_STYLE = {
  high: 'bg-alert',
  bad: 'bg-alert',
  medium: 'bg-amber',
  warn: 'bg-amber',
  low: 'bg-ink-faint',
  info: 'bg-ink-faint',
  good: 'bg-ok',
}

export default function DocAnalyzer() {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null) // {heuristic, ai?, aiError?}
  const fileRef = useRef(null)

  async function handleFile(f) {
    if (!f) return
    setError(null)
    setFileName(f.name)
    if (f.name.toLowerCase().endsWith('.pdf')) {
      try {
        const t = await extractPdfText(f)
        setText(t)
      } catch (e) {
        setError(`Couldn't read that PDF: ${e.message}`)
      }
    } else {
      setText(await f.text())
    }
  }

  async function evaluate() {
    const trimmed = text.trim()
    if (!trimmed) {
      setError('Paste the offer text or upload a file first.')
      return
    }
    setLoading(false)
    setError(null)
    // rule-based results render immediately; AI summary streams in after
    const heuristic = analyzeDocumentText(trimmed)
    setResult({ heuristic, ai: null, aiError: null, aiLoading: true })
    try {
      const ai = await evaluateWithAI(trimmed, heuristic)
      setResult({ heuristic, ai, aiError: null, aiLoading: false })
    } catch (e) {
      setResult({ heuristic, ai: null, aiError: e.message, aiLoading: false })
    }
  }

  const h = result?.heuristic
  const ai = result?.ai
  const displayScore = ai?.score ?? h?.localScore ?? 0
  const g = grade(displayScore)
  const flags = ai?.red_flags?.length
    ? ai.red_flags.map((f) => ({
        sev: f.severity === 'high' ? 'bad' : f.severity === 'medium' ? 'warn' : 'info',
        text: `${f.issue} — ${f.detail}`,
      }))
    : h?.flags || []
  const terms = ai?.key_terms?.length ? ai.key_terms : h?.terms || []

  return (
    <div>
      <div className="border border-rule bg-white">
        <div className="border-b border-rule px-5 py-3">
          <span className="text-sm font-medium text-ink">Offer document</span>
          <span className="ml-2 text-xs text-ink-faint">PDF or pasted text — leases, offer letters, loan terms, listing descriptions</span>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste the full text of the offer here — or drop a PDF above…"
          rows={9}
          className="w-full resize-y border-0 bg-transparent p-4 font-mono text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule px-4 py-3">
          <button
            onClick={() => fileRef.current?.click()}
            className="text-sm text-ink-soft underline decoration-rule underline-offset-4 hover:text-ink"
          >
            Upload PDF / .txt
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md"
            className="hidden"
            onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = '' }}
          />
          {fileName && <span className="font-mono text-xs text-ink-faint">{fileName}</span>}
          <button
            onClick={evaluate}
            disabled={!text.trim()}
            className="ml-auto bg-alert px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#7a191e] disabled:opacity-50"
          >
            {result?.aiLoading ? 'AI summary pending…' : 'Evaluate this offer'}
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-4 border-l-2 border-alert bg-alert-soft px-4 py-3 text-sm text-alert">{error}</p>
      )}

      {result && (
        <div className="mt-8 grid gap-6 lg:grid-cols-[300px_1fr]">
          <div className="border border-rule bg-white px-5 py-5">
            <div className="font-serif text-5xl font-semibold tabular-nums text-ink">{displayScore}</div>
            <div className="mt-1 text-xs uppercase tracking-wider text-ink-faint">deal score / 100</div>
            <div className="mt-3 h-1.5 w-full bg-rule">
              <div className={`h-full ${g.bar}`} style={{ width: `${displayScore}%` }} />
            </div>
            <div className={`mt-3 font-serif text-lg font-semibold ${g.color}`}>{g.label}</div>
            {ai?.verdict ? (
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">{ai.verdict}</p>
            ) : h?.guessType ? (
              <p className="mt-3 text-sm text-ink-faint">
                Detected offer type: <span className="font-medium text-ink-soft">{h.guessType}</span>
                {' '}({h.wordCount} words scanned)
              </p>
            ) : null}
            {result.aiLoading && (
              <p className="mt-3 animate-pulse border-t border-rule pt-3 text-xs text-ink-faint">
                Rule-based scan done — waiting on the AI summary (free model, can take up to a minute)…
              </p>
            )}
            {result.aiError && (
              <p className="mt-3 border-t border-rule pt-3 text-xs leading-relaxed text-ink-faint">
                AI summary unavailable ({result.aiError}) — rule-based flags above are complete.
              </p>
            )}
          </div>

          <div className="space-y-6">
            {ai?.summary && (
              <div className="border border-rule bg-white px-5 py-4">
                <h3 className="text-xs font-medium uppercase tracking-wider text-ink-faint">What this commits you to</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{ai.summary}</p>
              </div>
            )}

            {terms.length > 0 && (
              <div className="border border-rule bg-white">
                <h3 className="border-b border-rule px-5 py-3 text-xs font-medium uppercase tracking-wider text-ink-faint">Key terms found</h3>
                <dl className="divide-y divide-rule">
                  {terms.slice(0, 8).map((t, i) => (
                    <div key={i} className="flex gap-4 px-5 py-3 text-sm">
                      <dt className="w-36 shrink-0 text-ink-faint">{t.label}</dt>
                      <dd className="text-ink-soft">{t.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="border border-rule bg-white">
              <h3 className="border-b border-rule px-5 py-3 text-xs font-medium uppercase tracking-wider text-ink-faint">
                Flags ({flags.length})
              </h3>
              {flags.length === 0 ? (
                <p className="px-5 py-4 text-sm text-ink-soft">No red flags detected by the rule scan.</p>
              ) : (
                <ul className="divide-y divide-rule">
                  {flags.map((fl, i) => (
                    <li key={i} className="flex gap-3 px-5 py-3 text-sm leading-relaxed">
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${SEV_STYLE[fl.sev] || 'bg-ink-faint'}`} />
                      <span className="text-ink-soft">{fl.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
