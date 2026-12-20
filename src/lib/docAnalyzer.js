import * as pdfjsLib from 'pdfjs-dist'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

// ---------- PDF text extraction (client-side) ----------
export async function extractPdfText(file) {
  const data = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data }).promise
  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const tc = await page.getTextContent()
    pages.push(tc.items.map((it) => it.str).join(' '))
  }
  return pages.join('\n')
}

// ---------- Local rule-based evaluation (always runs) ----------
const TYPE_SIGNALS = {
  job: ['salary', 'hourly', 'wage', 'per hour', 'per week', 'overtime', 'pay rate', 'compensation', 'employee', 'full-time', 'part-time', 'shift'],
  lease: ['rent', 'lease', 'tenant', 'landlord', 'security deposit', 'sq ft', 'square feet', 'apartment', 'unit', 'pets allowed', 'utilities'],
  loan: ['apr', 'interest rate', 'principal', 'loan', 'borrow', 'finance', 'monthly payment', 'term', 'lender', 'credit score', 'down payment'],
  contract: ['subscription', 'auto-renew', 'renewal', 'cancel', 'membership', 'contract term', 'billing', 'per month', 'introductory', 'trial'],
}

const FLAG_RULES = [
  { sev: 'bad', re: /non-?refundable/i, text: 'Non-refundable fee/charge — you lose it even if you back out.' },
  { sev: 'bad', re: /auto-?renew/i, text: 'Auto-renewal clause — the deal extends unless you cancel in time.' },
  { sev: 'bad', re: /balloon payment/i, text: 'Balloon payment — a large sum due at the end of the term.' },
  { sev: 'bad', re: /prepayment penalty/i, text: 'Prepayment penalty — you can\'t pay it off early without a fee.' },
  { sev: 'bad', re: /(gift cards?|wire transfer|western union|moneygram|pay to apply|application fee.*(gift|crypto|wire))/i, text: 'Payment red flags — legitimate offers never require gift cards, wires, or crypto.' },
  { sev: 'bad', re: /(act now|limited time|today only|expires tonight|once in a lifetime)/i, text: 'Artificial urgency — a pressure tactic, not a real deadline.' },
  { sev: 'warn', re: /early termination/i, text: 'Early termination clause — check the fee and notice period.' },
  { sev: 'warn', re: /administrative fee|admin fee|processing fee|origination fee/i, text: 'Upfront fee — ask whether it\'s negotiable or avoidable.' },
  { sev: 'warn', re: /variable rate|adjustable rate|rate may (change|increase|vary)/i, text: 'Variable/adjustable rate — your cost can go up after signing.' },
  { sev: 'warn', re: /month-to-month|month to month/i, text: 'Month-to-month terms — flexible but usually pricier per month.' },
  { sev: 'warn', re: /no credit check|no income verification|guaranteed approval/i, text: '"No credit check / guaranteed approval" — often predatory lending dressed as easy access.' },
  { sev: 'warn', re: /mandatory (arbitration|fees|insurance|parking|pet)/i, text: 'Mandatory add-on — a fee you can\'t opt out of.' },
  { sev: 'warn', re: /introductory (price|rate)|promo(tional)? (price|rate)/i, text: 'Introductory pricing — confirm what the price becomes afterward.' },
  { sev: 'info', re: /security deposit/i, text: 'Security deposit — check refund conditions and timeline in writing.' },
  { sev: 'info', re: /utilities (not included|are not included|excluded)/i, text: 'Utilities not included — budget extra for electric/gas/water.' },
  { sev: 'info', re: /overtime/i, text: 'Overtime terms — verify rate and weekly threshold.' },
  { sev: 'info', re: / tips? /i, text: 'Tip-dependent pay — income fluctuates and may exclude overtime.' },
  { sev: 'good', re: /(written offer|written contract|in writing)/i, text: 'Requires written terms — good sign.' },
  { sev: 'good', re: /30[- ]day (notice|cancellation)/i, text: 'Reasonable cancellation notice period.' },
]

export function analyzeDocumentText(text) {
  const lower = text.toLowerCase()

  // guess offer type
  const scores = Object.fromEntries(
    Object.entries(TYPE_SIGNALS).map(([k, words]) => [
      k,
      words.reduce((n, w) => n + (lower.includes(w) ? 1 : 0), 0),
    ]),
  )
  const guessType = Object.entries(scores).sort((a, b) => b[1] - a[1])[0]

  const flags = []
  const seen = new Set()
  for (const rule of FLAG_RULES) {
    if (rule.re.test(text)) {
      const key = rule.text.slice(0, 30)
      if (!seen.has(key)) {
        seen.add(key)
        flags.push({ sev: rule.sev, text: rule.text })
      }
    }
  }

  // extract a few key terms with context
  const terms = []
  const depositM = text.match(/security deposit[^\n]{0,60}/i)
  if (depositM) terms.push({ label: 'Security deposit clause', value: depositM[0].trim().slice(0, 120) })
  const aprM = text.match(/(\d+(?:\.\d+)?)\s?%[^\n]{0,40}(?:APR|interest|rate)[^\n]{0,40}/i)
  if (aprM) terms.push({ label: 'Rate clause', value: aprM[0].trim().slice(0, 120) })
  const priceM = text.match(/(?:rent|price|payment|salary|wage)[^\n]{0,50}\$\s?[\d,]+(?:\.\d+)?[^\n]{0,30}/i)
  if (priceM) terms.push({ label: 'Price clause', value: priceM[0].trim().slice(0, 120) })

  const bad = flags.filter((f) => f.sev === 'bad').length
  const warn = flags.filter((f) => f.sev === 'warn').length
  const localScore = Math.max(20, 100 - bad * 25 - warn * 8)

  return {
    guessType: guessType[1] > 0 ? guessType[0] : null,
    typeScores: scores,
    flags,
    terms,
    localScore,
    wordCount: text.trim().split(/\s+/).length,
  }
}

// ---------- AI evaluation via Pollinations (free, keyless) ----------
export async function evaluateWithAI(text, heuristic) {
  const doc = text.slice(0, 4500)
  const prompt = [
    'You are a careful consumer-protection analyst evaluating a real-world offer or contract.',
    'The user suspects it may contain hidden costs or unfair clauses.',
    'A rule-based scan guessed the type as: ' + (heuristic.guessType || 'unknown') + '.',
    'Already-flagged issues: ' + (heuristic.flags.map((f) => f.text).join('; ') || 'none') + '.',
    '',
    'Read the document and respond with ONLY a JSON object (no markdown, no commentary):',
    '{"offer_type":"job|lease|loan|subscription|other","summary":"2-3 sentence plain-English summary of what this offer actually commits you to","key_terms":[{"label":"...","value":"..."}],"red_flags":[{"issue":"short name","severity":"high|medium|low","detail":"why it matters and what to ask"}],"verdict":"one sentence overall judgment","score":0-100}',
    '',
    'DOCUMENT:',
    doc,
  ].join('\n')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 45000)
  try {
    const res = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        model: 'openai',
      }),
    })
    if (!res.ok) throw new Error(`AI endpoint ${res.status}`)
    const data = await res.json()
    const content =
      typeof data === 'string'
        ? data
        : data?.choices?.[0]?.message?.content ?? data?.text ?? JSON.stringify(data)
    const json = extractJson(content)
    if (!json) throw new Error('AI returned unparseable output')
    return { ...json, source: 'ai' }
  } finally {
    clearTimeout(timeout)
  }
}

function extractJson(s) {
  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(s.slice(start, end + 1))
  } catch {
    return null
  }
}
