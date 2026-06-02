import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { INDIA_ACCOUNT_PROFILES } from "@/lib/indiaProfile";

const ONBOARDING_KEY = "tradelog:onboarding-complete:v1";

export function OnboardingWizard() {
  const [open, setOpen] = useState(() => localStorage.getItem(ONBOARDING_KEY) !== "1");
  const [step, setStep] = useState(1);
  const [accountName, setAccountName] = useState("NSE/BSE Stocks");
  const [broker, setBroker] = useState("Zerodha");
  const [currency, setCurrency] = useState("INR");
  const [balance, setBalance] = useState("500000");
  const navigate = useNavigate();
  const { showToast } = useToast();

  if (!open) return null;

  async function createAccountAndContinue() {
    const initialBalance = Number(balance);
    if (!accountName.trim() || Number.isNaN(initialBalance)) return;
    await window.tradelog.createAccount({
      name: accountName.trim(),
      broker: broker.trim() || null,
      currency: currency.trim() || "INR",
      initialBalance
    });
    setStep(2);
    showToast({ title: "Account created", type: "success" });
  }

  function useProfile(name: string) {
    const profile = INDIA_ACCOUNT_PROFILES.find((item) => item.name === name);
    if (!profile) return;
    setAccountName(profile.name);
    setBroker(profile.brokerDefault);
    setCurrency(profile.currency);
    setBalance(String(profile.initialBalance));
  }

  function finish() {
    localStorage.setItem(ONBOARDING_KEY, "1");
    setOpen(false);
    showToast({ title: "Onboarding complete", description: "You are ready to journal trades.", type: "success" });
  }

  return (
    <div className="fixed inset-0 z-[95] bg-black/40 p-4">
      <div className="mx-auto mt-[8vh] max-w-2xl rounded-2xl border bg-card p-5 shadow-2xl">
        <h2 className="text-2xl font-black">Welcome to Trading Journal</h2>
        <p className="mt-1 text-sm text-muted-foreground">India-first setup for stocks, options, futures, Bitcoin, and forex.</p>

        {step === 1 ? (
          <div className="mt-4 space-y-3">
            <h3 className="text-sm font-semibold">Step 1: Create your first account</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {INDIA_ACCOUNT_PROFILES.map((profile) => (
                <button key={profile.id} type="button" className="rounded-lg border p-2 text-left text-xs hover:bg-muted" onClick={() => useProfile(profile.name)}>
                  <div className="font-semibold" style={{ color: profile.color }}>{profile.name}</div>
                  <div className="text-muted-foreground">{profile.description}</div>
                </button>
              ))}
            </div>
            <Input value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Account name" />
            <Input value={broker} onChange={(e) => setBroker(e.target.value)} placeholder="Broker" />
            <div className="grid gap-2 sm:grid-cols-2">
              <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} placeholder="Currency" />
              <Input type="number" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="Initial balance" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={finish}>Skip</Button>
              <Button onClick={() => void createAccountAndContinue()}>Continue</Button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="mt-4 space-y-3">
            <h3 className="text-sm font-semibold">Step 2: Add your first trades</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  navigate("/import-export");
                  finish();
                }}
                className="rounded-xl border p-4 text-left hover:bg-muted"
              >
                <div className="font-bold">Import from broker CSV</div>
                <div className="text-xs text-muted-foreground">Use parser detection and column mapping to import quickly.</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate("/trades");
                  finish();
                }}
                className="rounded-xl border p-4 text-left hover:bg-muted"
              >
                <div className="font-bold">Add manually</div>
                <div className="text-xs text-muted-foreground">Open account-specific trade forms and start journaling right away.</div>
              </button>
            </div>
            <div className="flex justify-end">
              <Button variant="outline" onClick={finish}>Do this later</Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
