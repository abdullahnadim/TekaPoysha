"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import { db } from "@/lib/firebase/config";
import { collection, addDoc, serverTimestamp, query, where, onSnapshot, doc, updateDoc, increment } from "firebase/firestore";
import { Sparkles } from "lucide-react";

interface Wallet {
  id: string;
  name: string;
  isCreditCard?: boolean; // Flag to separate them visually in the UI
}

interface SmartRule {
  id: string;
  keyword: string;
  category: string;
  type: "expense" | "income";
}

export default function AddTransactionPage() {
  const { user } = useAuth();
  const router = useRouter();

  // Fetched Wallets & Cards
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loadingWallets, setLoadingWallets] = useState(true);

  // Smart Rules States
  const [smartRules, setSmartRules] = useState<SmartRule[]>([]);
  const [autoMatchedRule, setAutoMatchedRule] = useState<SmartRule | null>(null);

  // Form States
  const [type, setType] = useState<"expense" | "income" | "transfer">("expense");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);

  // Income/Expense specific
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState("");

  // Transfer specific
  const [fromAccount, setFromAccount] = useState("");
  const [toAccount, setToAccount] = useState("");
  const [transferFee, setTransferFee] = useState("");

  // Categories
  const expenseCategories = ["Food & Dining", "Transportation", "Shopping", "Housing", "Bills & Utilities", "Entertainment", "Healthcare", "Personal Care", "Education", "Other"];
  const incomeCategories = ["Salary", "Business", "Freelance", "Gifts", "Investments", "Other"];

  // Fetch Wallets, Credit Cards, AND Smart Rules
  useEffect(() => {
    if (!user) return;

    const qWallets = query(collection(db, "paymentMethods"), where("userId", "==", user.uid));
    const qCards = query(collection(db, "creditCards"), where("userId", "==", user.uid));
    const qRules = query(collection(db, "smartRules"), where("userId", "==", user.uid));

    let fetchedWallets: Wallet[] = [];
    let fetchedCards: Wallet[] = [];

    const updateUnifiedList = (standard: Wallet[], credit: Wallet[]) => {
      const combined = [...standard, ...credit];
      setWallets(combined);

      // Auto-select defaults only if they aren't already set
      if (combined.length > 0) {
        setAccount(prev => prev || combined[0].name);
        setFromAccount(prev => prev || combined[0].name);
        if (combined.length > 1) {
          setToAccount(prev => prev || combined[1].name);
        }
      }
      setLoadingWallets(false);
    };

    const unsubWallets = onSnapshot(qWallets, (snapshot) => {
      fetchedWallets = snapshot.docs.map((doc) => ({ id: doc.id, name: doc.data().name }));
      updateUnifiedList(fetchedWallets, fetchedCards);
    });

    const unsubCards = onSnapshot(qCards, (snapshot) => {
      fetchedCards = snapshot.docs.map((doc) => ({ id: doc.id, name: doc.data().cardName, isCreditCard: true }));
      updateUnifiedList(fetchedWallets, fetchedCards);
    });

    const unsubRules = onSnapshot(qRules, (snapshot) => {
      const rules = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as SmartRule));
      setSmartRules(rules);
    });

    return () => {
      unsubWallets();
      unsubCards();
      unsubRules();
    };
  }, [user]);

  // Smart Rules Auto-Matcher Engine
  useEffect(() => {
    if (type === "transfer" || !description.trim() || smartRules.length === 0) {
      setAutoMatchedRule(null);
      return;
    }

    const lowerDesc = description.toLowerCase();
    const match = smartRules.find((r) => lowerDesc.includes(r.keyword.toLowerCase()));

    if (match) {
      setCategory(match.category);
      if (match.type === "income" || match.type === "expense") {
        setType(match.type);
      }
      setAutoMatchedRule(match);
    } else {
      setAutoMatchedRule(null);
    }
  }, [description, smartRules, type]);

  // Build active category list (ensuring custom rule categories appear in dropdown)
  const baseCategories = type === "expense" ? expenseCategories : incomeCategories;
  const activeCategories = category && !baseCategories.includes(category)
    ? [category, ...baseCategories]
    : baseCategories;

  // Handle Form Submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !amount || Number(amount) <= 0) return;

    setLoading(true);

    try {
      if (type === "transfer") {
        if (fromAccount === toAccount) {
          alert("You cannot transfer money to the same account!");
          setLoading(false);
          return;
        }

        const numAmount = Number(amount);
        const numFee = Number(transferFee) || 0;

        // 1. Create the Transfer Record
        await addDoc(collection(db, "transactions"), {
          userId: user.uid,
          type: "transfer",
          amount: numAmount,
          fromAccount,
          toAccount,
          category: "Transfer",
          description: description || `Transfer to ${toAccount}`,
          date: new Date(date),
          createdAt: serverTimestamp(),
        });

        // 2. Log Transfer Fee
        if (numFee > 0) {
          await addDoc(collection(db, "transactions"), {
            userId: user.uid,
            type: "expense",
            amount: numFee,
            account: fromAccount, 
            category: "Transfer Fee",
            description: `Fee for transferring to ${toAccount}`,
            date: new Date(date),
            createdAt: serverTimestamp(),
          });
        }

        // 3. Sync to Credit Cards (if involved in the transfer)
        const fromWallet = wallets.find(w => w.name === fromAccount);
        const toWallet = wallets.find(w => w.name === toAccount);

        if (fromWallet?.isCreditCard) {
          await updateDoc(doc(db, "creditCards", fromWallet.id), {
            currentBalance: increment(numAmount + numFee)
          });
        }
        if (toWallet?.isCreditCard) {
          await updateDoc(doc(db, "creditCards", toWallet.id), {
            currentBalance: increment(-numAmount)
          });
        }

      } else {
        const numAmount = Number(amount);
        
        // 1. Create Standard Income/Expense Record
        await addDoc(collection(db, "transactions"), {
          userId: user.uid,
          type,
          amount: numAmount,
          category: category || (type === "expense" ? expenseCategories[0] : incomeCategories[0]),
          account,
          description,
          date: new Date(date),
          createdAt: serverTimestamp(),
        });

        // 2. Sync to Credit Card Balance
        const selectedWallet = wallets.find(w => w.name === account);
        if (selectedWallet?.isCreditCard) {
          const balanceChange = type === "expense" ? numAmount : -numAmount;
          await updateDoc(doc(db, "creditCards", selectedWallet.id), {
            currentBalance: increment(balanceChange)
          });
        }
      }

      router.push("/dashboard"); 
    } catch (error) {
      console.error("Error adding transaction:", error);
      alert("Failed to save transaction.");
      setLoading(false);
    }
  };

  if (!user || loadingWallets) return <div className="p-8 animate-pulse text-gray-500 font-bold">Loading Engine...</div>;

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-8">
      <div className="max-w-xl mx-auto">
        
        <div className="mb-8 flex items-center justify-between">
          <h1 className="text-3xl font-black text-gray-900">Add Record</h1>
          <button onClick={() => router.back()} className="text-gray-500 hover:text-gray-900 font-bold bg-white px-4 py-2 rounded-xl shadow-sm border border-gray-100">
            Cancel
          </button>
        </div>

        {wallets.length === 0 ? (
          <div className="bg-red-50 border-2 border-dashed border-red-200 p-8 rounded-3xl text-center">
            <h2 className="text-red-600 font-black text-xl mb-2">No Wallets Found!</h2>
            <p className="text-red-500 mb-6 font-medium">You need to create at least one wallet or credit card before you can add a transaction.</p>
            <button onClick={() => router.push("/dashboard/settings")} className="bg-red-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-red-700 shadow-sm">
              Go to Settings
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
            
            {/* TABS */}
            <div className="flex border-b border-gray-100 p-2 gap-2 bg-gray-50">
              <button 
                onClick={() => setType("expense")}
                className={`flex-1 py-3 rounded-xl font-black text-sm transition-all ${type === 'expense' ? 'bg-white text-red-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
              >
                Expense
              </button>
              <button 
                onClick={() => setType("income")}
                className={`flex-1 py-3 rounded-xl font-black text-sm transition-all ${type === 'income' ? 'bg-white text-green-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
              >
                Income
              </button>
              <button 
                onClick={() => setType("transfer")}
                className={`flex-1 py-3 rounded-xl font-black text-sm transition-all ${type === 'transfer' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
              >
                Transfer
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              
              {/* AMOUNT INPUT (MASSIVE) */}
              <div className="text-center">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block mb-2">Amount</label>
                <div className="flex items-center justify-center text-5xl font-black text-gray-900">
                  <span className={`mr-2 ${type === 'expense' ? 'text-red-500' : type === 'income' ? 'text-green-500' : 'text-blue-500'}`}>৳</span>
                  <input 
                    type="number" 
                    required 
                    autoFocus
                    min="1"
                    step="any"
                    value={amount} 
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full max-w-[200px] bg-transparent outline-none text-center placeholder-gray-200 p-0 focus:ring-0 border-none"
                    placeholder="0"
                  />
                </div>
              </div>

              {/* INCOME / EXPENSE FIELDS */}
              {type !== "transfer" && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Account / Card</label>
                      <select value={account} onChange={(e) => setAccount(e.target.value)} className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold text-gray-700 outline-none focus:border-blue-500 transition-colors">
                        <optgroup label="Standard Wallets">
                          {wallets.filter(w => !w.isCreditCard).map(w => <option key={w.id} value={w.name}>{w.name}</option>)}
                        </optgroup>
                        {wallets.some(w => w.isCreditCard) && (
                          <optgroup label="Credit Cards">
                            {wallets.filter(w => w.isCreditCard).map(w => <option key={w.id} value={w.name}>{w.name} 💳</option>)}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest">Category</label>
                        {autoMatchedRule && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full animate-in fade-in">
                            <Sparkles className="w-2.5 h-2.5" /> Auto
                          </span>
                        )}
                      </div>
                      <select 
                        value={category} 
                        onChange={(e) => {
                          setCategory(e.target.value);
                          setAutoMatchedRule(null); // Clear badge if user manually overrides
                        }} 
                        className={`w-full rounded-2xl p-4 font-bold text-gray-700 outline-none transition-colors border ${
                          autoMatchedRule 
                            ? "bg-blue-50/40 border-blue-300 focus:border-blue-500" 
                            : "bg-gray-50 border-gray-100 focus:border-blue-500"
                        }`}
                      >
                        {activeCategories.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* TRANSFER FIELDS */}
              {type === "transfer" && (
                <div className="space-y-4 bg-blue-50/50 p-4 rounded-2xl border border-blue-50">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-blue-400 uppercase tracking-widest mb-2">From</label>
                      <select value={fromAccount} onChange={(e) => setFromAccount(e.target.value)} className="w-full bg-white border border-blue-100 rounded-2xl p-4 font-bold text-gray-700 outline-none focus:border-blue-500">
                        <optgroup label="Standard Wallets">
                          {wallets.filter(w => !w.isCreditCard).map(w => <option key={w.id} value={w.name}>{w.name}</option>)}
                        </optgroup>
                        {wallets.some(w => w.isCreditCard) && (
                          <optgroup label="Credit Cards">
                            {wallets.filter(w => w.isCreditCard).map(w => <option key={w.id} value={w.name}>{w.name} 💳</option>)}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-blue-400 uppercase tracking-widest mb-2">To</label>
                      <select value={toAccount} onChange={(e) => setToAccount(e.target.value)} className="w-full bg-white border border-blue-100 rounded-2xl p-4 font-bold text-gray-700 outline-none focus:border-blue-500">
                        <optgroup label="Standard Wallets">
                          {wallets.filter(w => !w.isCreditCard).map(w => <option key={w.id} value={w.name}>{w.name}</option>)}
                        </optgroup>
                        {wallets.some(w => w.isCreditCard) && (
                          <optgroup label="Credit Cards">
                            {wallets.filter(w => w.isCreditCard).map(w => <option key={w.id} value={w.name}>{w.name} 💳</option>)}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-blue-400 uppercase tracking-widest mb-2">Transfer Fee (Optional)</label>
                    <div className="relative">
                      <span className="absolute left-4 top-4 text-gray-400 font-bold">৳</span>
                      <input 
                        type="number" 
                        min="0"
                        step="any"
                        value={transferFee} 
                        onChange={(e) => setTransferFee(e.target.value)}
                        className="w-full bg-white border border-blue-100 rounded-2xl pl-8 pr-4 py-4 font-bold text-gray-700 outline-none focus:border-blue-500"
                        placeholder="e.g., 5"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* COMMON FIELDS: DATE & DESCRIPTION */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-100 pt-6">
                <div>
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Date</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold text-gray-700 outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Note (Optional)</label>
                  <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full bg-gray-50 border border-gray-100 rounded-2xl p-4 font-bold text-gray-700 outline-none focus:border-blue-500 placeholder-gray-400" placeholder="What was this for?" />
                </div>
              </div>

              {/* SUBMIT BUTTON */}
              <button 
                type="submit" 
                disabled={loading}
                className={`w-full py-4 rounded-2xl font-black text-white text-lg shadow-sm transition-all ${
                  loading ? 'bg-gray-400 cursor-not-allowed' : 
                  type === 'expense' ? 'bg-red-600 hover:bg-red-700 hover:shadow-md' : 
                  type === 'income' ? 'bg-green-600 hover:bg-green-700 hover:shadow-md' : 
                  'bg-blue-600 hover:bg-blue-700 hover:shadow-md'
                }`}
              >
                {loading ? "Saving to Vault..." : `Save ${type.charAt(0).toUpperCase() + type.slice(1)}`}
              </button>

            </form>
          </div>
        )}
      </div>
    </div>
  );
}