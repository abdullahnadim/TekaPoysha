"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthContext";
import { db } from "@/lib/firebase/config";
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import LoadingShield from "@/components/ui/LoadingShield";
import { Sparkles, Plus, Trash2, ArrowRight, Wand2, Search, CheckCircle2 } from "lucide-react";

interface SmartRule {
  id: string;
  keyword: string;
  category: string;
  type: "expense" | "income";
}

const STARTER_RULES = [
  { keyword: "pathao", category: "Transport", type: "expense" },
  { keyword: "uber", category: "Transport", type: "expense" },
  { keyword: "foodpanda", category: "Food & Dining", type: "expense" },
  { keyword: "chaldal", category: "Groceries", type: "expense" },
  { keyword: "shwapno", category: "Groceries", type: "expense" },
  { keyword: "salary", category: "Salary", type: "income" },
] as const;

export default function SmartRulesPage() {
  const { user } = useAuth();
  const [rules, setRules] = useState<SmartRule[]>([]);
  const [loading, setLoading] = useState(true);

  // Form States
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState<"expense" | "income">("expense");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Live Tester State
  const [testInput, setTestInput] = useState("");

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "smartRules"), where("userId", "==", user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched: SmartRule[] = [];
      snapshot.forEach((d) => fetched.push({ id: d.id, ...d.data() } as SmartRule));
      setRules(fetched);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !keyword.trim() || !category.trim()) return;

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, "smartRules"), {
        userId: user.uid,
        keyword: keyword.trim().toLowerCase(),
        category: category.trim(),
        type,
        createdAt: serverTimestamp(),
      });
      setKeyword("");
      setCategory("");
    } catch (err) {
      console.error("Failed to add rule:", err);
      alert("Could not save rule.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddStarters = async () => {
    if (!user) return;
    setIsSubmitting(true);
    try {
      const existingKeywords = new Set(rules.map((r) => r.keyword.toLowerCase()));
      for (const starter of STARTER_RULES) {
        if (!existingKeywords.has(starter.keyword)) {
          await addDoc(collection(db, "smartRules"), {
            userId: user.uid,
            ...starter,
            createdAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      console.error("Error adding starter rules:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await deleteDoc(doc(db, "smartRules", id));
    } catch (err) {
      console.error("Failed to delete rule:", err);
    }
  };

  // Live Matcher Preview
  const matchedRule = testInput.trim()
    ? rules.find((r) => testInput.toLowerCase().includes(r.keyword.toLowerCase()))
    : null;

  if (loading) return <LoadingShield text="Loading Smart Rules..." />;

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8 font-sans pb-28">
      <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">

        {/* HEADER */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
          <div>
            <h1 className="text-3xl font-black text-gray-900 tracking-tight flex items-center gap-3">
              <Sparkles className="w-7 h-7 text-blue-600" /> Smart Rules
            </h1>
            <p className="text-gray-500 mt-1 font-medium">
              Auto-categorize transactions the moment you type a keyword.
            </p>
          </div>
          <Link
            href="/dashboard/settings"
            className="px-6 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-colors"
          >
            Back to Settings
          </Link>
        </div>

        {/* CREATE RULE CARD */}
        <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-gray-900">Create New Rule</h2>
            {rules.length === 0 && (
              <button
                onClick={handleAddStarters}
                disabled={isSubmitting}
                className="flex items-center gap-1.5 text-xs font-bold bg-blue-50 text-blue-600 px-3 py-2 rounded-xl hover:bg-blue-100 transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" /> Load Starter Pack
              </button>
            )}
          </div>

          <form onSubmit={handleAddRule} className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder='If note contains (e.g., "pathao")'
              className="md:col-span-1 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-bold text-gray-800 outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
            <input
              type="text"
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder='Set category (e.g., "Transport")'
              className="md:col-span-1 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-bold text-gray-800 outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value as "expense" | "income")}
              className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-bold text-gray-700 outline-none focus:border-blue-500 focus:bg-white transition-all"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center justify-center gap-2 bg-gray-900 hover:bg-black text-white font-bold rounded-xl py-3 px-5 shadow-sm transition-all active:scale-95 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" /> Add Rule
            </button>
          </form>
        </div>

        {/* LIVE RULE TESTER */}
        <div className="bg-blue-50/60 p-6 rounded-3xl border border-blue-100">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-4 top-3.5 text-blue-400" />
              <input
                type="text"
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
                placeholder='Test a note here... (e.g. "Paid Pathao bike to office")'
                className="w-full bg-white border border-blue-200 rounded-xl pl-10 pr-4 py-3 text-sm font-medium text-gray-800 outline-none focus:border-blue-500"
              />
            </div>
            <div className="min-w-[200px]">
              {matchedRule ? (
                <div className="flex items-center gap-2 bg-emerald-100 text-emerald-800 px-4 py-2.5 rounded-xl text-xs font-black">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Matched: {matchedRule.category}
                </div>
              ) : (
                <div className="text-xs font-bold text-blue-400 px-2">
                  {testInput ? "No matching rule found" : "Type to test your rules"}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ACTIVE RULES LIST */}
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-50 flex justify-between items-center">
            <h3 className="font-bold text-gray-900 text-lg">Active Rules ({rules.length})</h3>
          </div>

          {rules.length === 0 ? (
            <div className="p-12 text-center text-gray-400">
              <Sparkles className="w-8 h-8 mx-auto mb-3 opacity-40" />
              <p className="font-bold text-gray-700">No rules configured yet</p>
              <p className="text-sm mt-1">Add a rule above or load the starter pack to automate your ledger.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-5 flex items-center justify-between hover:bg-gray-50 transition-colors group"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="px-3 py-1 bg-gray-100 text-gray-800 rounded-lg text-xs font-black tracking-wide">
                      "{rule.keyword}"
                    </span>
                    <ArrowRight className="w-4 h-4 text-gray-300" />
                    <span className="px-3 py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-black">
                      {rule.category}
                    </span>
                    <span
                      className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${
                        rule.type === "income"
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-red-50 text-red-600"
                      }`}
                    >
                      {rule.type}
                    </span>
                  </div>

                  <button
                    onClick={() => handleDeleteRule(rule.id)}
                    className="p-2 text-gray-300 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                    title="Delete Rule"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}