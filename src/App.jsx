import { useMemo, useState } from 'react'
import { ANALYZERS, grade } from './lib/analyzers.js'
import DocAnalyzer from './components/DocAnalyzer.jsx'

const HISTORY_KEY = 'offeranalyzer.history.v1'

const FORMS = {
  job: [
    { key: 'payType', label: 'Pay type', type: 'select', options: [['hourly', 'Hourly wage'], ['salary', 'Salary / annual']] },
    { key: 'payAmount', label: 'Pay amount', type: 'number', prefix: '$', hint: 'per hour, or per year for salary' },
    { key: 'hoursPerWeek', label: 'Hours per week', type: 'number' },
    { key: 'unpaidTrainingHours', label: 'Unpaid training hours (one-time)', type: 'number', default: 0 },
    { key: 'weeklyCosts', label: 'Weekly work costs — transport, gear, uniforms', type: 'number', prefix: '$', default: 0 },
    { key: 'taxRate', label: 'Est. total tax rate', type: 'number', suffix: '%', default: 22, hint: 'rough fed+state guess' },
    { key: 'minWage', label: 'Your local minimum wage', type: 'number', prefix: '$', default: 7.25 },
    { key: 'mostlyTips', label: 'Most pay is tips / commission', type: 'checkbox' },
    { key: 'noWrittenOffer', label: 'No written offer yet', type: 'checkbox' },
  ],
  lease: [
    { key: 'rent', label: 'Advertised monthly rent', type: 'number', prefix: '$' },
    { key: 'months', label: 'Lease length (months)', type: 'number', default: 12 },
    { key: 'deposit', label: 'Security deposit', type: 'number', prefix: '$', default: 0 },
    { key: 'adminFee', label: 'Admin / application fee (non-refundable)', type: 'number', prefix: '$', default: 0 },
    { key: 'petRent', label: 'Pet rent / fee (monthly)', type: 'number', prefix: '$', default: 0 },
    { key: 'parking', label: 'Parking (monthly)', type: 'number', prefix: '$', default: 0 },
    { key: 'amenity', label: 'Amenity / facility fee (monthly)', type: 'number', prefix: '$', default: 0 },
    { key: 'insurance', label: 'Required renters insurance (monthly)', type: 'number', prefix: '$', default: 15 },
    { key: 'utilities', label: 'Avg. monthly utilities (if not included)', type: 'number', prefix: '$', default: 120 },
    { key: 'utilitiesIncluded', label: 'Utilities included in rent', type: 'checkbox' },
    { key: 'earlyTermFee', label: 'Early termination fee', type: 'number', prefix: '$', default: 0 },
  ],
  loan: [
    { key: 'principal', label: 'Amount borrowed', type: 'number', prefix: '$' },
    { key: 'apr', label: 'APR', type: 'number', suffix: '%', step: '0.01' },
    { key: 'months', label: 'Term (months)', type: 'number', default: 60 },
    { key: 'originationFee', label: 'Origination / processing fee', type: 'number', prefix: '$', default: 0 },
    { key: 'balloon', label: 'Balloon payment due at end', type: 'number', prefix: '$', default: 0 },
    { key: 'prepayPenalty', label: 'Prepayment penalty applies', type: 'checkbox' },
  ],
  contract: [
    { key: 'price', label: 'Price', type: 'number', prefix: '$', hint: 'per month, or per year if annual billing' },
    { key: 'billing', label: 'Billing cycle', type: 'select', options: [['monthly', 'Monthly'], ['annual', 'Annual']] },
    { key: 'introPrice', label: 'Introductory price (if lower)', type: 'number', prefix: '$', default: 0 },
    { key: 'introMonths', label: 'Intro period (months)', type: 'number', default: 0 },
    { key: 'contractMonths', label: 'Contract length (months, 0 = month-to-month)', type: 'number', default: 0 },
    { key: 'cancellationFee', label: 'Early cancellation fee', type: 'number', prefix: '$', default: 0 },
    { key: 'autoRenew', label: 'Auto-renews', type: 'checkbox' },
    { key: 'reminderOffered', label: 'They offer a renewal reminder', type: 'checkbox' },
    { key: 'usagePerMonth', label: 'Times you\'d use it per month', type: 'number', default: 0 },
  ],
}

const DEFAULTS = Object.fromEntries(
  Object.entries(FORMS).map(([k, fields]) => [
    k,
    Object.fromEntries(fields.map((f) => [f.key, f.default ?? (f.type === 'checkbox' ? false : f.type === 'select' ? f.options[0][0] : '')])),
  ]),
)

export default function App() {
  const [type, setType] = useState('job')
  const [form, setForm] = useState(DEFAULTS)
  const [history, setHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') } catch { return [] }
  })

  const fields = FORMS[type] || []
  const values = form[type] || {}

  const result = useMemo(() => {
    if (!FORMS[type]) return null
    const filled = Object.values(values).some((v) => v !== '' && v !== false && v !== 0)
    if (!filled) return null
    try {
      return ANALYZERS[type].fn(values)
    } catch {
      return null
    }
  }, [type, values])

  const g = result ? grade(result.score) : null

  function setField(key, value) {
    setForm((f) => ({ ...f, [type]: { ...f[type], [key]: value } }))
  }

  function saveAnalysis() {
    if (!result) return
    const entry = {
      id: Date.now(),
      type,
      label: ANALYZERS[type].label,
      inputs: { ...values },
      score: result.score,
      grade: g.label,
      date: new Date().toLocaleString(),
    }
    const next = [entry, ...history].slice(0, 50)
    setHistory(next)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  }

  function clearHistory() {
    setHistory([])
    localStorage.setItem(HISTORY_KEY, '[]')
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-5xl items-baseline justify-between px-6 py-5">
          <span className="font-serif text-xl font-semibold tracking-tight text-ink">Offer Analyzer</span>
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-ink-faint">the real cost of saying yes</span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-24 pt-12">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-alert">Consumer decision tool</p>
        <h1 className="mt-4 max-w-2xl font-serif text-4xl font-semibold leading-[1.1] tracking-tight text-ink sm:text-5xl">
          The offer looks fine. The math might not.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
          Job offers, leases, loans and contracts are priced to look simpler than
          they are. Enter the actual terms — fees, unpaid time, balloons,
          auto-renew traps — and Offer Analyzer computes what the deal really
          costs you and flags the clauses worth negotiating.
        </p>

        <div className="mt-10 flex flex-wrap gap-1 border-b border-rule">
          {Object.entries(ANALYZERS).map(([key, a]) => (
            <button
              key={key}
              onClick={() => setType(key)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors ${
                type === key
                  ? 'border-b-2 border-alert text-ink'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              {a.label}
            </button>
          ))}
          <button
            onClick={() => setType('document')}
            className={`px-4 py-2.5 text-sm font-medium transition-colors ${
              type === 'document'
                ? 'border-b-2 border-alert text-ink'
                : 'text-ink-soft hover:text-ink'
            }`}
          >
            Offer document
          </button>
        </div>

        {type === 'document' ? (
          <div className="mt-8">
            <DocAnalyzer />
          </div>
        ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
          <section className="border border-rule bg-white">
            <div className="grid gap-x-6 gap-y-5 p-6 sm:grid-cols-2">
              {fields.map((f) => (
                <Field
                  key={f.key}
                  def={f}
                  value={values[f.key]}
                  onChange={(v) => setField(f.key, v)}
                />
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-rule px-6 py-3">
              <p className="text-xs text-ink-faint">Everything runs in your browser — nothing is sent anywhere.</p>
              <button
                onClick={saveAnalysis}
                disabled={!result}
                className="text-sm font-medium text-ink underline decoration-alert underline-offset-4 hover:text-alert disabled:opacity-40"
              >
                Save this analysis
              </button>
            </div>
          </section>

          <aside className="lg:sticky lg:top-8 lg:self-start">
            {!result && (
              <div className="border border-dashed border-rule px-6 py-10 text-center text-sm text-ink-faint">
                Fill in the terms on the left — the analysis appears here live.
              </div>
            )}
            {result && g && (
              <div className="border border-rule bg-white">
                <div className="border-b border-rule px-6 py-5">
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="font-serif text-5xl font-semibold tabular-nums text-ink">{result.score}</div>
                      <div className="mt-1 text-xs uppercase tracking-wider text-ink-faint">deal score / 100</div>
                    </div>
                    <div className={`text-right font-serif text-xl font-semibold ${g.color}`}>{g.label}</div>
                  </div>
                  <div className="mt-3 h-1.5 w-full bg-rule">
                    <div className={`h-full ${g.bar}`} style={{ width: `${result.score}%` }} />
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-px border-b border-rule bg-rule">
                  {result.metrics.map((m) => (
                    <div key={m.label} className="bg-white px-4 py-3">
                      <dt className="text-[11px] uppercase tracking-wider text-ink-faint">{m.label}</dt>
                      <dd className="mt-0.5 font-serif text-xl tabular-nums text-ink">{m.value}</dd>
                      {m.hint && <dd className="text-[11px] text-ink-faint">{m.hint}</dd>}
                    </div>
                  ))}
                </dl>

                <ul className="divide-y divide-rule">
                  {result.flags.map((fl, i) => (
                    <li key={i} className="flex gap-3 px-5 py-3 text-sm leading-relaxed">
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                          fl.sev === 'bad' ? 'bg-alert' : fl.sev === 'warn' ? 'bg-amber' : fl.sev === 'good' ? 'bg-ok' : 'bg-ink-faint'
                        }`}
                      />
                      <span className={fl.sev === 'bad' ? 'text-ink' : 'text-ink-soft'}>{fl.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
        )}

        {history.length > 0 && (
          <section className="mt-16 border-t border-rule pt-8">
            <div className="flex items-baseline justify-between">
              <h2 className="font-serif text-xl font-semibold text-ink">Saved analyses</h2>
              <button onClick={clearHistory} className="text-xs text-ink-faint underline hover:text-ink">clear all</button>
            </div>
            <ul className="mt-4 divide-y divide-rule border-y border-rule">
              {history.map((h) => (
                <li key={h.id} className="flex items-baseline justify-between gap-4 py-3 text-sm">
                  <div>
                    <span className="font-medium text-ink">{h.label}</span>
                    <span className="ml-2 text-ink-faint">{h.date}</span>
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-xs text-ink-faint">{h.grade}</span>
                    <span className={`font-serif text-lg tabular-nums ${h.score >= 60 ? 'text-ok' : h.score >= 40 ? 'text-amber' : 'text-alert'}`}>
                      {h.score}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-16 border-t border-rule pt-8">
          <h2 className="font-serif text-xl font-semibold text-ink">Why this exists</h2>
          <div className="mt-4 max-w-2xl space-y-4 text-sm leading-relaxed text-ink-soft">
            <p>
              Offers are engineered to be hard to compare. A "$2,400/mo apartment"
              with $400 in mandatory fees isn't $2,400. A "$18/hr job" with 10
              unpaid training hours and $60/week in transport isn't $18. A "0%
              intro" subscription that triples in month three isn't a discount.
              Most people find out the real number <em>after</em> signing.
            </p>
            <p>
              Offer Analyzer does the arithmetic nobody does at the kitchen
              table: fully-loaded costs, amortized fees, effective APR including
              origination, real hourly wage after unpaid time — then grades the
              deal and names the specific clauses worth negotiating.
            </p>
            <p className="text-xs text-ink-faint">
              Estimates only — tax rates, market comparisons and legal limits vary
              by location. Always read the actual contract.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex max-w-5xl flex-wrap items-baseline justify-between gap-2 px-6 py-6 text-xs text-ink-faint">
          <span>Offer Analyzer — built for Blind Spot 2026</span>
          <span>Runs entirely in your browser</span>
        </div>
      </footer>
    </div>
  )
}

function Field({ def, value, onChange }) {
  const cls = 'w-full border border-rule bg-white px-3 py-2 text-sm text-ink outline-none focus:border-ink'
  return (
    <label className="block">
      {def.type !== 'checkbox' && (
        <span className="text-xs font-medium uppercase tracking-wider text-ink-faint">{def.label}</span>
      )}
      {def.type === 'select' ? (
        <select className={`${cls} mt-1.5`} value={value} onChange={(e) => onChange(e.target.value)}>
          {def.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : def.type === 'checkbox' ? (
        <span className="mt-2 flex items-center gap-2 text-sm normal-case tracking-normal text-ink-soft">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#8f1d22]" />
          {def.label}
        </span>
      ) : (
        <span className="mt-1.5 flex items-center">
          {def.prefix && <span className="border border-r-0 border-rule bg-paper px-2 py-2 text-sm text-ink-faint">{def.prefix}</span>}
          <input
            type="number"
            step={def.step || 'any'}
            value={value}
            onChange={(e) => onChange(e.target.value === '' ? '' : +e.target.value)}
            className={`${cls} ${def.prefix ? 'rounded-l-none' : ''}`}
          />
          {def.suffix && <span className="border border-l-0 border-rule bg-paper px-2 py-2 text-sm text-ink-faint">{def.suffix}</span>}
        </span>
      )}
      {def.type !== 'checkbox' && def.hint && <span className="mt-1 block text-[11px] text-ink-faint">{def.hint}</span>}
    </label>
  )
}
