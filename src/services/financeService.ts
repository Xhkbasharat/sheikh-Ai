import { nextNumericId, requireUserUid, toDate, userCol } from '../lib/firestore.ts';
import type { FinanceBudget, FinanceEntry, FinanceSummaryPayload } from '../types/database.ts';

const guestEntries = new Map<string, FinanceEntry[]>();
const guestBudgets = new Map<string, FinanceBudget[]>();

function mapEntry(raw: Record<string, any>): FinanceEntry {
  return {
    id: Number(raw.id),
    type: (raw.type || 'expense') as FinanceEntry['type'],
    category: String(raw.category || 'General'),
    description: String(raw.description || ''),
    amount: Number(raw.amount || 0),
    currency: String(raw.currency || 'USD'),
    entryDate: String(raw.entryDate || new Date().toISOString().split('T')[0]),
    recurring: Boolean(raw.recurring),
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function mapBudget(raw: Record<string, any>): FinanceBudget {
  return {
    id: Number(raw.id),
    category: String(raw.category || 'General'),
    monthlyLimit: Number(raw.monthlyLimit || 0),
    currency: String(raw.currency || 'USD'),
    createdAt: raw.createdAt ? toDate(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? toDate(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export async function listFinanceData(
  userId: number | null | undefined,
  sessionKey = 'guest'
): Promise<{ entries: FinanceEntry[]; budgets: FinanceBudget[]; summary: FinanceSummaryPayload }> {
  let entries: FinanceEntry[] = [];
  let budgets: FinanceBudget[] = [];

  if (!userId || userId <= 0) {
    entries = [...(guestEntries.get(sessionKey) || [])];
    budgets = [...(guestBudgets.get(sessionKey) || [])];
  } else {
    const uid = await requireUserUid(userId);
    const [eSnap, bSnap] = await Promise.all([
      userCol(uid, 'financeEntries').get(),
      userCol(uid, 'financeBudgets').get(),
    ]);
    entries = eSnap.docs.map((d) => mapEntry(d.data())).sort((a, b) => b.entryDate.localeCompare(a.entryDate));
    budgets = bSnap.docs.map((d) => mapBudget(d.data())).sort((a, b) => a.category.localeCompare(b.category));
  }

  return { entries, budgets, summary: computeFinanceSummary(entries, budgets) };
}

export function computeFinanceSummary(entries: FinanceEntry[], budgets: FinanceBudget[]): FinanceSummaryPayload {
  const currency = entries[0]?.currency || budgets[0]?.currency || 'USD';
  let totalIncome = 0;
  let totalExpenses = 0;
  let totalSubscriptions = 0;

  const monthlyMap = new Map<string, { income: number; expenses: number }>();
  const categorySpent = new Map<string, number>();

  for (const e of entries) {
    const amt = Math.max(0, Number(e.amount) || 0);
    const month = (e.entryDate || '').slice(0, 7) || new Date().toISOString().slice(0, 7);
    const mBucket = monthlyMap.get(month) || { income: 0, expenses: 0 };

    if (e.type === 'income') {
      totalIncome += amt;
      mBucket.income += amt;
    } else {
      totalExpenses += amt;
      mBucket.expenses += amt;
      if (e.type === 'subscription') totalSubscriptions += amt;
      categorySpent.set(e.category, (categorySpent.get(e.category) || 0) + amt);
    }
    monthlyMap.set(month, mBucket);
  }

  const netSavings = Number((totalIncome - totalExpenses).toFixed(2));
  const savingsRatePercent = totalIncome > 0 ? Number(((netSavings / totalIncome) * 100).toFixed(1)) : 0;

  const monthlySeries = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      income: Number(v.income.toFixed(2)),
      expenses: Number(v.expenses.toFixed(2)),
      net: Number((v.income - v.expenses).toFixed(2)),
    }));

  const budgetByCat = new Map(budgets.map((b) => [b.category.toLowerCase(), b.monthlyLimit]));
  const allCats = new Set([...categorySpent.keys(), ...budgets.map((b) => b.category)]);

  const categoryBreakdown = Array.from(allCats).map((cat) => {
    const spent = Number((categorySpent.get(cat) || 0).toFixed(2));
    const limit = budgetByCat.has(cat.toLowerCase()) ? Number(budgetByCat.get(cat.toLowerCase())) : null;
    return {
      category: cat,
      spent,
      limit,
      overBudget: limit !== null && spent > limit,
    };
  });

  const alerts: Array<{ severity: 'warning' | 'info'; message: string }> = [];
  for (const row of categoryBreakdown) {
    if (row.overBudget && row.limit !== null) {
      alerts.push({
        severity: 'warning',
        message: `${row.category} spending (${currency} ${row.spent.toFixed(2)}) exceeds monthly budget (${currency} ${row.limit.toFixed(2)}).`,
      });
    } else if (row.limit !== null && row.limit > 0 && row.spent >= row.limit * 0.85) {
      alerts.push({
        severity: 'info',
        message: `${row.category} has reached ${Math.round((row.spent / row.limit) * 100)}% of its monthly budget.`,
      });
    }
  }
  if (totalSubscriptions > 0 && totalIncome > 0 && totalSubscriptions / totalIncome > 0.2) {
    alerts.push({
      severity: 'info',
      message: `Recurring subscriptions represent ${Math.round((totalSubscriptions / totalIncome) * 100)}% of recorded income.`,
    });
  }

  const activeMonths = Math.max(1, monthlySeries.length);
  const avgMonthlyNet = netSavings / activeMonths;
  const horizonMonths = 6;
  const projectedNetSavings = Number((avgMonthlyNet * horizonMonths).toFixed(2));

  return {
    currency,
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpenses: Number(totalExpenses.toFixed(2)),
    totalSubscriptions: Number(totalSubscriptions.toFixed(2)),
    netSavings,
    savingsRatePercent,
    monthlySeries,
    categoryBreakdown,
    alerts,
    forecast: {
      horizonMonths,
      projectedNetSavings,
      assumptions: [
        `Extrapolated linearly across ${activeMonths} recorded month(s) (avg net ${currency} ${avgMonthlyNet.toFixed(2)}/mo).`,
        'Assumes recurring income and subscriptions remain constant without unexpected one-off expenses.',
      ],
      uncertaintyNote:
        'Scenario projection only — real savings fluctuate with variable expenses, taxes, and market conditions. Does not constitute financial or investment advice.',
    },
  };
}

export async function addFinanceEntry(
  userId: number | null | undefined,
  input: {
    type: 'income' | 'expense' | 'subscription';
    category: string;
    description: string;
    amount: number;
    currency?: string;
    entryDate?: string;
    recurring?: boolean;
  },
  sessionKey = 'guest'
): Promise<FinanceEntry> {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Amount must be a non-negative number.');
  const desc = String(input.description || '').trim().slice(0, 400);
  if (!desc) throw new Error('Description is required.');

  const now = new Date();
  const entry: FinanceEntry = {
    id: nextNumericId(),
    type: ['income', 'expense', 'subscription'].includes(input.type) ? input.type : 'expense',
    category: String(input.category || 'General').trim().slice(0, 80) || 'General',
    description: desc,
    amount: Number(amount.toFixed(2)),
    currency: String(input.currency || 'USD').trim().toUpperCase().slice(0, 12) || 'USD',
    entryDate: String(input.entryDate || now.toISOString().split('T')[0]).slice(0, 32),
    recurring: Boolean(input.recurring || input.type === 'subscription'),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestEntries.get(sessionKey) || [];
    arr.unshift(entry);
    guestEntries.set(sessionKey, arr);
    return entry;
  }

  const uid = await requireUserUid(userId);
  await userCol(uid, 'financeEntries')
    .doc(String(entry.id))
    .set({
      ...entry,
      uid,
      createdAt: now,
      updatedAt: now,
    });
  return entry;
}

export async function deleteFinanceEntry(
  userId: number | null | undefined,
  entryId: number,
  sessionKey = 'guest'
): Promise<boolean> {
  if (!userId || userId <= 0) {
    const arr = guestEntries.get(sessionKey) || [];
    guestEntries.set(
      sessionKey,
      arr.filter((e) => e.id !== entryId)
    );
    return true;
  }
  const uid = await requireUserUid(userId);
  await userCol(uid, 'financeEntries').doc(String(entryId)).delete();
  return true;
}

export async function upsertFinanceBudget(
  userId: number | null | undefined,
  input: { category: string; monthlyLimit: number; currency?: string },
  sessionKey = 'guest'
): Promise<FinanceBudget> {
  const category = String(input.category || '').trim().slice(0, 80);
  if (!category) throw new Error('Category is required.');
  const monthlyLimit = Number(input.monthlyLimit);
  if (!Number.isFinite(monthlyLimit) || monthlyLimit < 0) throw new Error('Monthly limit must be non-negative.');

  const now = new Date();
  const budget: FinanceBudget = {
    id: nextNumericId(),
    category,
    monthlyLimit: Number(monthlyLimit.toFixed(2)),
    currency: String(input.currency || 'USD').trim().toUpperCase().slice(0, 12) || 'USD',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  if (!userId || userId <= 0) {
    const arr = guestBudgets.get(sessionKey) || [];
    const idx = arr.findIndex((b) => b.category.toLowerCase() === category.toLowerCase());
    if (idx >= 0) {
      budget.id = arr[idx].id;
      arr[idx] = budget;
    } else {
      arr.push(budget);
    }
    guestBudgets.set(sessionKey, arr);
    return budget;
  }

  const uid = await requireUserUid(userId);
  const existing = await userCol(uid, 'financeBudgets').get();
  const match = existing.docs.find(
    (d) => String(d.data().category || '').toLowerCase() === category.toLowerCase()
  );
  if (match) {
    budget.id = Number(match.data().id);
    await match.ref.set({ monthlyLimit: budget.monthlyLimit, currency: budget.currency, updatedAt: now }, { merge: true });
    return budget;
  }
  await userCol(uid, 'financeBudgets')
    .doc(String(budget.id))
    .set({ ...budget, uid, createdAt: now, updatedAt: now });
  return budget;
}

export async function importFinanceCsv(
  userId: number | null | undefined,
  csvText: string,
  sessionKey = 'guest'
): Promise<{ importedCount: number; skippedRows: number }> {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) throw new Error('CSV content is empty.');

  let importedCount = 0;
  let skippedRows = 0;

  for (let i = 0; i < lines.length && importedCount < 100; i += 1) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    if (i === 0 && /amount|type|date|description/i.test(lines[i])) continue; // header
    // Expected flexible order: date,type,category,description,amount[,currency]
    const dateVal = /^\d{4}-\d{2}-\d{2}/.test(cols[0] || '') ? cols[0].slice(0, 10) : new Date().toISOString().split('T')[0];
    const typeRaw = (cols[1] || '').toLowerCase();
    const type: 'income' | 'expense' | 'subscription' =
      typeRaw === 'income' ? 'income' : typeRaw === 'subscription' ? 'subscription' : 'expense';
    const category = cols[2] || 'Imported';
    const description = cols[3] || cols[0] || 'CSV Transaction';
    const numericCandidate = Number((cols[4] ?? cols[1] ?? '').replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(numericCandidate) || numericCandidate <= 0) {
      skippedRows += 1;
      continue;
    }
    await addFinanceEntry(
      userId,
      {
        type,
        category,
        description,
        amount: Math.abs(numericCandidate),
        currency: cols[5] || 'USD',
        entryDate: dateVal,
      },
      sessionKey
    );
    importedCount += 1;
  }

  return { importedCount, skippedRows };
}
