import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Plus,
  Trash2,
  AlertTriangle,
  UploadCloud,
  TrendingUp,
  ShieldAlert,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import type { FinanceBudget, FinanceEntry, FinanceSummaryPayload } from '../types/database';
import { osModulesApi } from '../services/osModulesApi';
import { audioService } from '../services/audio';

interface FinanceViewProps {
  onNotify?: (title: string, message: string, type?: 'info' | 'success' | 'alert') => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({ onNotify }) => {
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [budgets, setBudgets] = useState<FinanceBudget[]>([]);
  const [summary, setSummary] = useState<FinanceSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Entry form
  const [type, setType] = useState<'income' | 'expense' | 'subscription'>('expense');
  const [category, setCategory] = useState('Operations');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [recurring, setRecurring] = useState(false);

  // Budget form
  const [budgetCategory, setBudgetCategory] = useState('Operations');
  const [budgetLimit, setBudgetLimit] = useState('');

  // CSV importer
  const [csvText, setCsvText] = useState('');
  const [showCsvModal, setShowCsvModal] = useState(false);

  const loadFinance = async () => {
    setLoading(true);
    try {
      const res = await osModulesApi.getFinanceData();
      setEntries(res.entries || []);
      setBudgets(res.budgets || []);
      setSummary(res.summary);
    } catch (err: any) {
      setError(err?.message || 'Unable to load financial intelligence.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFinance();
  }, []);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0 || !description.trim()) return;
    setError(null);
    try {
      const res = await osModulesApi.addFinanceEntry({
        type,
        category: category.trim() || 'General',
        description: description.trim(),
        amount: num,
        entryDate,
        recurring,
      });
      setEntries(res.entries);
      setBudgets(res.budgets);
      setSummary(res.summary);
      setDescription('');
      setAmount('');
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Failed to add ledger entry.');
      audioService.playAlert();
    }
  };

  const handleUpsertBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(budgetLimit);
    if (!Number.isFinite(num) || num <= 0 || !budgetCategory.trim()) return;
    try {
      const res = await osModulesApi.upsertFinanceBudget({
        category: budgetCategory.trim(),
        monthlyLimit: num,
      });
      setEntries(res.entries);
      setBudgets(res.budgets);
      setSummary(res.summary);
      setBudgetLimit('');
      audioService.playSuccess();
    } catch (err: any) {
      setError(err?.message || 'Failed to set category budget.');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    try {
      const res = await osModulesApi.importFinanceCsv(csvText.trim());
      setEntries(res.entries);
      setBudgets(res.budgets);
      setSummary(res.summary);
      setCsvText('');
      setShowCsvModal(false);
      audioService.playSuccess();
      onNotify?.('CSV Imported', `Imported ${res.importedCount} ledger entries (${res.skippedRows} skipped).`, 'success');
    } catch (err: any) {
      setError(err?.message || 'CSV import failed.');
    }
  };

  const handleDeleteEntry = async (id: number) => {
    try {
      const res = await osModulesApi.deleteFinanceEntry(id);
      setEntries(res.entries);
      setBudgets(res.budgets);
      setSummary(res.summary);
      audioService.playClick();
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    }
  };

  const fmt = (val: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: summary?.currency || 'USD' }).format(val || 0);

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Header */}
      <div className="titanium-panel p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/35 text-[var(--sheikh-accent)] shrink-0">
            <Wallet size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-[var(--sheikh-text-strong)]">Personal Finance & Spend Intelligence</h2>
            <p className="text-xs text-[var(--sheikh-text-muted)] mt-0.5">
              Deterministic cash-flow ledger, subscription tracking, category budget thresholds, CSV import, and 6-month scenario projection.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowCsvModal(true)}
          className="px-4 py-2 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] hover:border-[var(--sheikh-accent)] text-xs font-mono text-[var(--sheikh-text)] flex items-center gap-1.5 whitespace-nowrap"
        >
          <UploadCloud size={14} />
          <span>Import CSV Ledger</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">{error}</div>
      )}

      {/* Alerts Banner */}
      {summary && summary.alerts.length > 0 && (
        <div className="space-y-2">
          {summary.alerts.map((al, i) => (
            <div
              key={i}
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                al.severity === 'warning'
                  ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                  : 'bg-[var(--sheikh-surface-solid)] border-[var(--sheikh-border)] text-[var(--sheikh-text)]'
              }`}
            >
              <AlertTriangle size={14} className={al.severity === 'warning' ? 'text-amber-400 shrink-0' : 'text-cyan-400 shrink-0'} />
              <span>{al.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* 4 KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="titanium-panel p-4 rounded-xl">
            <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Total Income</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">{fmt(summary.totalIncome)}</div>
          </div>
          <div className="titanium-panel p-4 rounded-xl">
            <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Total Expenses</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-rose-400 mt-1">{fmt(summary.totalExpenses)}</div>
          </div>
          <div className="titanium-panel p-4 rounded-xl">
            <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Subscriptions</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-300 mt-1">{fmt(summary.totalSubscriptions)}</div>
          </div>
          <div className="titanium-panel p-4 rounded-xl">
            <div className="text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">Net Savings</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-accent)] mt-1">
              {fmt(summary.netSavings)}
            </div>
            <div className="text-[11px] font-mono text-[var(--sheikh-text-muted)] tabular-nums mt-0.5">
              Savings Rate: {summary.savingsRatePercent}%
            </div>
          </div>
        </div>
      )}

      {/* Charts + Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
            <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Monthly Cash Flow</span>
          </div>
          {summary && summary.monthlySeries.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs font-mono text-[var(--sheikh-text-muted)]">
              Add income or expense entries to render cash flow analytics.
            </div>
          )}

          {/* Category Budgets Progress */}
          {summary && summary.categoryBreakdown.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[var(--sheikh-border)]">
              <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Category Spend vs Budget</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {summary.categoryBreakdown.map((cat) => {
                  const pct = cat.limit ? Math.min(100, Math.round((cat.spent / cat.limit) * 100)) : 0;
                  return (
                    <div
                      key={cat.category}
                      className="p-3 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-semibold text-[var(--sheikh-text-strong)]">{cat.category}</span>
                        <span className={cat.overBudget ? 'text-rose-400 font-mono' : 'text-[var(--sheikh-text-muted)] font-mono'}>
                          {fmt(cat.spent)} {cat.limit ? `/ ${fmt(cat.limit)}` : ''}
                        </span>
                      </div>
                      {cat.limit && (
                        <div className="h-1.5 rounded-full bg-[var(--sheikh-bg)] overflow-hidden">
                          <div
                            className={`h-full ${cat.overBudget ? 'bg-rose-500' : 'bg-[var(--sheikh-accent)]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <form onSubmit={handleAddEntry} className="titanium-panel p-5 rounded-2xl space-y-3 text-xs">
            <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
              Log Financial Entry
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as 'income' | 'expense' | 'subscription')}
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="subscription">Subscription</option>
              </select>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category"
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
              />
            </div>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description (e.g. Cloud GPU cluster, Retainer...)"
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount"
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 font-mono tabular-nums text-[var(--sheikh-text-strong)]"
              />
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 font-mono text-[var(--sheikh-text-strong)]"
              />
            </div>
            <label className="flex items-center gap-2 text-[11px] font-mono text-[var(--sheikh-text-muted)]">
              <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} className="accent-cyan-400" />
              <span>Recurring Monthly</span>
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[var(--sheikh-accent)] text-slate-950 font-semibold font-mono flex items-center justify-center gap-1.5"
            >
              <Plus size={14} />
              <span>Add Entry</span>
            </button>
          </form>

          <form onSubmit={handleUpsertBudget} className="titanium-panel p-5 rounded-2xl space-y-3 text-xs">
            <div className="text-xs font-mono uppercase text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
              Set Category Budget ({budgets.length} active)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={budgetCategory}
                onChange={(e) => setBudgetCategory(e.target.value)}
                placeholder="Category"
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 text-[var(--sheikh-text-strong)]"
              />
              <input
                type="number"
                step="0.01"
                required
                value={budgetLimit}
                onChange={(e) => setBudgetLimit(e.target.value)}
                placeholder="Monthly Limit"
                className="bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-lg p-2 font-mono tabular-nums text-[var(--sheikh-text-strong)]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-accent)]/40 text-[var(--sheikh-accent)] font-mono font-semibold"
            >
              Save Budget Limit
            </button>
          </form>
        </div>
      </div>

      {/* Forecast & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {summary && (
          <div className="titanium-panel p-5 rounded-2xl space-y-3 text-xs">
            <div className="flex items-center gap-2 text-xs font-mono uppercase text-[var(--sheikh-accent)] pb-2 border-b border-[var(--sheikh-border)]">
              <TrendingUp size={14} />
              <span>{summary.forecast.horizonMonths}-Month Projection</span>
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-[var(--sheikh-text-strong)]">
              {fmt(summary.forecast.projectedNetSavings)}
            </div>
            <div className="space-y-1 text-[11px] text-[var(--sheikh-text-muted)]">
              {summary.forecast.assumptions.map((a, i) => (
                <div key={i}>• {a}</div>
              ))}
            </div>
            <div className="p-3 rounded-lg bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] text-[11px] text-amber-300/90 flex items-start gap-2">
              <ShieldAlert size={13} className="shrink-0 mt-0.5" />
              <span>{summary.forecast.uncertaintyNote}</span>
            </div>
          </div>
        )}

        <div className="lg:col-span-2 titanium-panel p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--sheikh-border)]">
            <span className="text-xs font-mono uppercase text-[var(--sheikh-accent)]">Transaction Ledger</span>
            <span className="text-xs font-mono text-[var(--sheikh-text-muted)] tabular-nums">{entries.length} entries</span>
          </div>
          {loading ? (
            <div className="py-8 text-center text-xs font-mono text-[var(--sheikh-text-muted)]">Loading ledger...</div>
          ) : entries.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--sheikh-text-muted)]">
              No transactions yet. Add an entry or import a CSV statement.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--sheikh-border)] text-[10px] font-mono uppercase text-[var(--sheikh-text-muted)]">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sheikh-border)]/60">
                  {entries.map((e) => (
                    <tr key={e.id}>
                      <td className="py-2 pr-3 font-mono tabular-nums text-[var(--sheikh-text-muted)]">{e.entryDate}</td>
                      <td className="py-2 pr-3 font-mono uppercase text-[10px] text-[var(--sheikh-accent)]">{e.type}</td>
                      <td className="py-2 pr-3 text-[var(--sheikh-text)]">{e.category}</td>
                      <td className="py-2 pr-3 text-[var(--sheikh-text-strong)]">{e.description}</td>
                      <td
                        className={`py-2 pr-3 text-right font-mono tabular-nums ${
                          e.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {e.type === 'income' ? '+' : '-'}
                        {fmt(e.amount)}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(e.id)}
                          className="text-[var(--sheikh-text-muted)] hover:text-rose-400 p-1"
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showCsvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <form onSubmit={handleImportCsv} className="titanium-panel p-6 rounded-2xl max-w-lg w-full space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[var(--sheikh-text-strong)]">Import CSV Ledger Statement</h3>
            <p className="text-[var(--sheikh-text-muted)]">
              Paste CSV rows with columns: <span className="font-mono">date,type,category,description,amount</span> (or upload a CSV file).
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) f.text().then(setCsvText);
              }}
              className="block w-full text-xs text-[var(--sheikh-text-muted)]"
            />
            <textarea
              rows={6}
              required
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'date,type,category,description,amount\n2026-11-01,income,Consulting,Retainer,4200\n2026-11-03,expense,Cloud,Hosting,180'}
              className="w-full bg-[var(--sheikh-surface-solid)] border border-[var(--sheikh-border)] rounded-xl p-3 font-mono text-[11px] text-[var(--sheikh-text-strong)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="px-4 py-2 rounded-lg text-[var(--sheikh-text-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[var(--sheikh-accent)] text-slate-950 font-semibold font-mono"
              >
                Import Rows
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
