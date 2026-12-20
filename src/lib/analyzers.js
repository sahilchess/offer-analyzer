// Offer Analyzer — pure computation, no backend.
// Each analyzer returns { metrics: [{label, value, hint?}], flags: [{sev, text}], score }
// sev: 'bad' | 'warn' | 'info' | 'good'

export const num = (v, d = 0) =>
  v == null || isNaN(v) ? '—' : Number(v).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })

export const money = (v, d = 0) => (v == null || isNaN(v) ? '—' : `${v < 0 ? '−' : ''}$${num(Math.abs(v), d)}`)

export function grade(score) {
  if (score >= 80) return { label: 'Solid deal', color: 'text-ok', bar: 'bg-ok' }
  if (score >= 60) return { label: 'Worth a closer look', color: 'text-amber', bar: 'bg-amber' }
  if (score >= 40) return { label: 'Push for better terms', color: 'text-alert', bar: 'bg-alert' }
  return { label: 'Walk away', color: 'text-alert', bar: 'bg-alert' }
}

function clampScore(s) { return Math.max(0, Math.min(100, Math.round(s))) }

// Solve for the annual rate where PV(payments + balloon) = amount financed.
function effectiveRateDecimal(financed, monthly, n, balloon) {
  if (!monthly || !n) return null
  const pv = (r) => {
    let v = balloon > 0 ? balloon / Math.pow(1 + r, n) : 0
    for (let i = 1; i <= n; i++) v += monthly / Math.pow(1 + r, i)
    return v
  }
  let lo = 0, hi = 2 // up to 200% APR
  if (pv(lo) <= financed) return 0
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2
    if (pv(mid) > financed) lo = mid; else hi = mid
  }
  return (lo + hi) / 2
}

// ---------- JOB OFFER ----------
export function analyzeJob(f) {
  const metrics = []
  const flags = []
  let score = 100

  const hourlyRate = f.payType === 'hourly' ? +f.payAmount : +f.payAmount / (f.hoursPerWeek * 52)
  const annualGross = f.payType === 'hourly' ? hourlyRate * f.hoursPerWeek * 52 : +f.payAmount
  const weeklyGross = annualGross / 52
  const weeklyCosts = +f.weeklyCosts || 0
  const unpaidHrs = +f.unpaidTrainingHours || 0
  const taxes = +f.taxRate || 0.22
  const minWage = +f.minWage || 7.25

  const annualCosts = weeklyCosts * 52
  const unpaidLostWages = unpaidHrs * hourlyRate
  const paidHours = f.hoursPerWeek * 52
  const totalHours = paidHours + unpaidHrs
  const effectiveHourly = totalHours > 0 ? (annualGross - annualCosts - unpaidLostWages) / totalHours : 0
  const netWeekly = weeklyGross * (1 - taxes) - weeklyCosts

  metrics.push(
    { label: 'Gross pay', value: money(annualGross), hint: f.payType === 'salary' ? 'per year' : `${money(hourlyRate, 2)}/hr × ${f.hoursPerWeek}h/wk` },
    { label: 'Est. take-home', value: `${money(netWeekly)}/wk`, hint: `after ~${Math.round(taxes * 100)}% taxes & work costs` },
    { label: 'Real hourly wage', value: money(effectiveHourly, 2), hint: 'after costs + unpaid time' },
    { label: 'Unpaid share', value: `${num(totalHours ? (unpaidHrs / totalHours) * 100 : 0, 1)}%`, hint: 'of all hours worked' },
  )

  if (effectiveHourly < minWage) {
    flags.push({ sev: 'bad', text: `Real wage ${money(effectiveHourly, 2)}/hr is below the ${money(minWage, 2)} minimum wage once transport, gear and unpaid time are counted.` })
    score -= 35
  } else if (effectiveHourly < minWage * 1.3) {
    flags.push({ sev: 'warn', text: `Real wage ${money(effectiveHourly, 2)}/hr barely clears minimum wage after hidden costs.` })
    score -= 15
  } else {
    flags.push({ sev: 'good', text: `Real wage ${money(effectiveHourly, 2)}/hr holds up after costs — ${Math.round(((effectiveHourly - hourlyRate) / hourlyRate) * 100)}% below the headline rate though.` })
  }

  if (unpaidHrs > 0) {
    const share = totalHours ? (unpaidHrs / totalHours) * 100 : 0
    if (share > 10) {
      flags.push({ sev: 'bad', text: `${num(unpaidHrs)} unpaid training hours = ${num(share, 1)}% of all time — effectively a ${money(unpaidLostWages)} pay cut.` })
      score -= 20
    } else {
      flags.push({ sev: 'warn', text: `${num(unpaidHrs)}h unpaid training time — clarify whether it's paid in later shifts.` })
      score -= 8
    }
  }

  if (annualCosts > annualGross * 0.15) {
    flags.push({ sev: 'warn', text: `Work-related costs eat ${num((annualCosts / annualGross) * 100)}% of gross pay.` })
    score -= 10
  }

  if (f.mostlyTips) {
    flags.push({ sev: 'warn', text: 'Pay depends heavily on tips/commission — income is unpredictable and often excluded from overtime.' })
    score -= 12
  }
  if (f.noWrittenOffer) {
    flags.push({ sev: 'warn', text: 'No written offer — get pay rate, schedule and deductions in writing before accepting.' })
    score -= 8
  }
  return { metrics, flags, score: clampScore(score) }
}

// ---------- LEASE ----------
export function analyzeLease(f) {
  const metrics = []
  const flags = []
  let score = 100

  const rent = +f.rent || 0
  const months = +f.months || 12
  const deposit = +f.deposit || 0
  const adminFee = +f.adminFee || 0
  const petRent = +f.petRent || 0
  const parking = +f.parking || 0
  const amenity = +f.amenity || 0
  const insurance = +f.insurance || 0
  const utilities = f.utilitiesIncluded ? 0 : (+f.utilities || 0)
  const earlyTerm = +f.earlyTermFee || 0

  const monthlyFees = petRent + parking + amenity + insurance + utilities
  const trueMonthly = rent + monthlyFees
  const moveIn = rent + deposit + adminFee
  const leaseTotal = trueMonthly * months + deposit + adminFee
  const effectiveMonthly = leaseTotal / months
  const mandatoryPct = rent ? ((adminFee + petRent + parking + amenity) / rent) * 100 : 0

  metrics.push(
    { label: 'True monthly cost', value: money(trueMonthly), hint: 'rent + all monthly fees' },
    { label: 'Effective monthly', value: money(effectiveMonthly), hint: 'amortized over the lease incl. move-in costs' },
    { label: 'Move-in cost', value: money(moveIn), hint: 'first month + deposit + fees' },
    { label: 'Total lease cost', value: money(leaseTotal), hint: `over ${months} months` },
  )

  if (mandatoryPct > 15) {
    flags.push({ sev: 'bad', text: `Mandatory fees are ${num(mandatoryPct)}% of rent — that's ${money(adminFee + petRent + parking + amenity)}/mo on top of advertised rent.` })
    score -= 30
  } else if (mandatoryPct > 8) {
    flags.push({ sev: 'warn', text: `Mandatory fees add ${num(mandatoryPct)}% to advertised rent.` })
    score -= 12
  } else {
    flags.push({ sev: 'good', text: 'Mandatory fees are a modest share of rent.' })
  }

  if (deposit > rent * 2) {
    flags.push({ sev: 'warn', text: `Security deposit (${money(deposit)}) exceeds two months' rent — several states cap this.` })
    score -= 12
  }
  if (!f.utilitiesIncluded && utilities === 0) {
    flags.push({ sev: 'info', text: 'Utilities not included — ask for the average monthly utility bill in writing.' })
  }
  if (earlyTerm > 0) {
    flags.push({ sev: 'warn', text: `Early termination fee of ${money(earlyTerm)} — you are locked in for ${months} months.` })
    score -= 8
  }
  if (adminFee > 0) {
    flags.push({ sev: 'info', text: `${money(adminFee)} admin fee is often non-refundable — negotiate or find a place without one.` })
  }
  return { metrics, flags, score: clampScore(score) }
}

// ---------- LOAN / FINANCING ----------
export function analyzeLoan(f) {
  const metrics = []
  const flags = []
  let score = 100

  const P = +f.principal || 0
  const apr = +f.apr || 0
  const n = +f.months || 0
  const origination = +f.originationFee || 0
  const balloon = +f.balloon || 0
  const r = apr / 100 / 12

  // amortize (P - PV(balloon)) over n months
  const pvBalloon = balloon > 0 ? balloon / Math.pow(1 + r, n) : 0
  const amortBase = P - pvBalloon
  const monthly = n > 0 ? (r > 0 ? amortBase * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : amortBase / n) : 0
  const totalPaid = monthly * n + balloon + origination
  const totalInterest = totalPaid - P
  const eff = effectiveRateDecimal(Math.max(P - origination, 1), monthly, n, balloon)
  const effectiveApr = eff != null ? eff * 12 * 100 : apr

  metrics.push(
    { label: 'Monthly payment', value: money(monthly), hint: balloon > 0 ? `plus ${money(balloon)} balloon at end` : undefined },
    { label: 'Total interest', value: money(totalInterest), hint: `${num((totalInterest / P) * 100)}% of principal` },
    { label: 'Total cost', value: money(totalPaid), hint: 'payments + fees + balloon' },
    { label: 'Effective APR', value: `${num(effectiveApr, 1)}%`, hint: 'incl. origination fees' },
  )

  if (apr > 36) {
    flags.push({ sev: 'bad', text: `${num(apr, 1)}% APR is in predatory-lending territory — many states cap rates near 36%.` })
    score -= 45
  } else if (apr > 20) {
    flags.push({ sev: 'warn', text: `${num(apr, 1)}% APR is expensive — you'll pay ${money(totalInterest)} in interest.` })
    score -= 30
  } else if (apr > 12) {
    flags.push({ sev: 'warn', text: `${num(apr, 1)}% APR — shop around; the same loan can cost thousands less elsewhere.` })
    score -= 15
  } else if (apr > 8) {
    flags.push({ sev: 'info', text: `${num(apr, 1)}% APR — check whether a credit union or secured card beats this.` })
  }

  if (origination > P * 0.05) {
    flags.push({ sev: 'warn', text: `Origination fee of ${money(origination)} is ${num((origination / P) * 100)}% of the loan — negotiate it down or roll it in visibly.` })
    score -= 12
  }
  if (balloon > P * 0.2) {
    flags.push({ sev: 'bad', text: `${money(balloon)} balloon payment due at the end — the "cheap" monthly payment hides a huge final bill.` })
    score -= 25
  } else if (balloon > 0) {
    flags.push({ sev: 'warn', text: `Balloon payment of ${money(balloon)} — make sure you can actually pay it.` })
    score -= 10
  }
  if (f.prepayPenalty) {
    flags.push({ sev: 'warn', text: 'Prepayment penalty — you can\'t pay it off early without a fee.' })
    score -= 10
  }
  if (n > 72 && P > 5000) {
    flags.push({ sev: 'info', text: `${n}-month term keeps payments low but total interest high — check the 3-year vs 5-year cost.` })
  }
  return { metrics, flags, score: clampScore(score) }
}

// ---------- SUBSCRIPTION / CONTRACT ----------
export function analyzeContract(f) {
  const metrics = []
  const flags = []
  let score = 100

  const price = +f.price || 0
  const annual = f.billing === 'annual'
  const monthlyList = annual ? price / 12 : price
  const intro = +f.introPrice || 0
  const introMonths = Math.min(+f.introMonths || 0, +f.contractMonths || 0)
  const contractMonths = +f.contractMonths || 0
  const cancelFee = +f.cancellationFee || 0
  const usage = +f.usagePerMonth || 0
  const hasIntro = intro > 0 && intro < monthlyList

  // cost over contract (or first 12 months if month-to-month)
  const horizon = contractMonths > 0 ? contractMonths : 12
  let totalCost = 0
  for (let m = 0; m < horizon; m++) {
    const inIntro = hasIntro && m < introMonths
    const monthly = inIntro ? (annual ? intro / 12 : intro) : monthlyList
    totalCost += monthly
  }
  const effectiveMonthly = horizon > 0 ? totalCost / horizon : monthlyList
  const introSavingsPct = hasIntro ? ((monthlyList - (annual ? intro / 12 : intro)) / monthlyList) * 100 : 0

  metrics.push(
    { label: 'Effective monthly', value: money(effectiveMonthly), hint: hasIntro ? `incl. intro pricing` : undefined },
    { label: `${horizon}-month cost`, value: money(totalCost), hint: contractMonths > 0 ? 'full contract' : 'first year, month-to-month' },
    { label: 'List price', value: money(monthlyList) + '/mo', hint: annual ? `billed ${money(price)}/yr` : 'per month' },
    { label: 'Cost per use', value: usage ? money(effectiveMonthly / usage, 2) : '—', hint: usage ? `${usage} uses/mo` : 'enter usage to see' },
  )

  if (hasIntro) {
    flags.push({
      sev: 'warn',
      text: `Intro price ${money(annual ? intro / 12 : intro, 2)}/mo jumps to ${money(monthlyList, 2)}/mo after ${introMonths} month${introMonths === 1 ? '' : 's'} — a ${num(introSavingsPct)}% increase. Set a calendar reminder.`,
    })
    score -= 12
  }
  if (f.autoRenew && !f.reminderOffered) {
    flags.push({ sev: 'warn', text: 'Auto-renews with no reminder — you must cancel manually before the deadline.' })
    score -= 10
  }
  if (cancelFee > monthlyList) {
    flags.push({ sev: 'bad', text: `Cancellation fee (${money(cancelFee)}) exceeds one month — leaving early costs more than staying.` })
    score -= 20
  } else if (cancelFee > 0) {
    flags.push({ sev: 'warn', text: `Early cancellation fee: ${money(cancelFee)}.` })
    score -= 8
  }
  if (contractMonths > 12) {
    flags.push({ sev: 'warn', text: `${contractMonths}-month contract — you're locked in even if you stop using it.` })
    score -= 10
  } else if (contractMonths === 0) {
    flags.push({ sev: 'good', text: 'Month-to-month — you can leave anytime.' })
  }
  if (usage && effectiveMonthly / usage > 5) {
    flags.push({ sev: 'info', text: `Each use costs ~${money(effectiveMonthly / usage, 2)} — at ${usage} uses/mo that's ${money(effectiveMonthly * usage)}/mo of value.` })
  }
  return { metrics, flags, score: clampScore(score) }
}

export const ANALYZERS = {
  job: { label: 'Job offer', fn: analyzeJob },
  lease: { label: 'Apartment lease', fn: analyzeLease },
  loan: { label: 'Loan / financing', fn: analyzeLoan },
  contract: { label: 'Subscription / contract', fn: analyzeContract },
}
