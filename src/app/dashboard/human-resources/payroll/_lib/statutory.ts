/**
 * Kenyan statutory payroll calculation (2024/25 rules). The ONE place payslip numbers are computed.
 * Pure functions only: safe to import from server actions and client components.
 *
 *   NSSF (Tier I + II)   6% of pensionable pay up to 72,000 (max 4,320); employer matches
 *   SHA                  2.75% of gross, minimum 300
 *   Housing Levy         1.5% of gross (employee) + 1.5% (employer)
 *   PAYE                 monthly bands on (gross - NSSF - SHA - Housing Levy), less personal relief 2,400
 */
export const STATUTORY = {
  nssfRate: 0.06,
  nssfLowerLimit: 8_000,
  nssfUpperLimit: 72_000,
  shaRate: 0.0275,
  shaMinimum: 300,
  housingLevyRate: 0.015,
  personalRelief: 2_400,
  payeBands: [
    { upTo: 24_000, rate: 0.1 },
    { upTo: 32_333, rate: 0.25 },
    { upTo: 500_000, rate: 0.3 },
    { upTo: 800_000, rate: 0.325 },
    { upTo: Infinity, rate: 0.35 },
  ],
} as const;

export type PayItem = { name: string; amount: number };

export type PayslipBreakdown = {
  basic: number;
  allowanceItems: PayItem[];
  allowances: number;
  gross: number;
  nssf: number;
  sha: number;
  housingLevy: number;
  taxablePay: number;
  payeBeforeRelief: number;
  personalRelief: number;
  paye: number;
  otherItems: PayItem[];
  other: number;
  totalDeductions: number;
  net: number;
  employerNssf: number;
  employerHousingLevy: number;
};

/** A configured allowance or deduction: fixed KES amount or % of basic pay. */
export type PayRule = { name: string; type: string; amount: number | null; percentage: number | null };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function nssfContribution(gross: number) {
  return r2(Math.min(Math.max(gross, 0), STATUTORY.nssfUpperLimit) * STATUTORY.nssfRate);
}

export function payeOnTaxable(taxable: number) {
  let tax = 0;
  let lower = 0;
  for (const band of STATUTORY.payeBands) {
    if (taxable <= lower) break;
    tax += (Math.min(taxable, band.upTo) - lower) * band.rate;
    lower = band.upTo;
  }
  return r2(tax);
}

export function ruleAmount(rule: PayRule, basic: number) {
  if (rule.percentage != null && rule.percentage > 0) return r2((basic * rule.percentage) / 100);
  return r2(rule.amount ?? 0);
}

export function isAllowance(type: string) {
  return type.toLowerCase() === "allowance";
}

/** Computes one staff member's payslip from basic pay and the school's allowance/deduction rules. */
export function computePayslip(basic: number, rules: PayRule[] = []): PayslipBreakdown {
  basic = r2(Math.max(basic, 0));
  const allowanceItems = rules.filter((r) => isAllowance(r.type)).map((r) => ({ name: r.name, amount: ruleAmount(r, basic) }));
  const otherItems = rules.filter((r) => !isAllowance(r.type)).map((r) => ({ name: r.name, amount: ruleAmount(r, basic) }));
  const allowances = r2(allowanceItems.reduce((s, i) => s + i.amount, 0));
  const gross = r2(basic + allowances);

  const nssf = nssfContribution(gross);
  const sha = gross > 0 ? r2(Math.max(gross * STATUTORY.shaRate, STATUTORY.shaMinimum)) : 0;
  const housingLevy = r2(gross * STATUTORY.housingLevyRate);
  const taxablePay = r2(Math.max(gross - nssf - sha - housingLevy, 0));
  const payeBeforeRelief = payeOnTaxable(taxablePay);
  const paye = r2(Math.max(payeBeforeRelief - STATUTORY.personalRelief, 0));
  const other = r2(otherItems.reduce((s, i) => s + i.amount, 0));
  const totalDeductions = r2(paye + nssf + sha + housingLevy + other);
  const net = r2(gross - totalDeductions);

  return {
    basic,
    allowanceItems,
    allowances,
    gross,
    nssf,
    sha,
    housingLevy,
    taxablePay,
    payeBeforeRelief,
    personalRelief: r2(Math.min(STATUTORY.personalRelief, payeBeforeRelief)),
    paye,
    otherItems,
    other,
    totalDeductions,
    net,
    employerNssf: nssf,
    employerHousingLevy: housingLevy,
  };
}

/** Sums payslip breakdowns into the totals postPayrollRun expects. */
export function runTotals(breakdowns: PayslipBreakdown[]) {
  const sum = (k: keyof PayslipBreakdown) => r2(breakdowns.reduce((s, b) => s + (Number(b[k]) || 0), 0));
  return {
    gross: sum("gross"),
    paye: sum("paye"),
    nssf: sum("nssf"),
    sha: sum("sha"),
    housingLevy: sum("housingLevy"),
    otherDeductions: sum("other"),
    net: sum("net"),
    employerNssf: sum("employerNssf"),
    employerHousingLevy: sum("employerHousingLevy"),
  };
}
