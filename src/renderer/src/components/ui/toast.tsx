import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (input: { title: string; description?: string; type?: ToastType }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((input: { title: string; description?: string; type?: ToastType }) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const next: ToastItem = {
      id,
      title: input.title,
      description: input.description,
      type: input.type ?? "info"
    };
    setItems((prev) => [...prev, next]);
    window.setTimeout(() => remove(id), 3200);
  }, [remove]);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[320px] max-w-[90vw] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={[
              "pointer-events-auto rounded-xl border p-3 shadow-lg backdrop-blur animate-toast-in",
              item.type === "success" ? "border-emerald-300 bg-emerald-50" : "",
              item.type === "error" ? "border-red-300 bg-red-50" : "",
              item.type === "info" ? "border-slate-300 bg-card" : ""
            ].join(" ")}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-bold">{item.title}</div>
                {item.description ? <div className="text-xs text-muted-foreground">{item.description}</div> : null}
              </div>
              <button type="button" className="rounded p-1 hover:bg-black/10" onClick={() => remove(item.id)}>
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
