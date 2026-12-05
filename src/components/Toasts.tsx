import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { useCallback, useState } from "react";

export type ToastKind = "success" | "error" | "info";
type Toast = { id: number; kind: ToastKind; text: string };

let nextId = 1;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((text: string, kind: ToastKind = "info") => {
    const id = nextId++;
    setToasts((list) => [...list.slice(-2), { id, kind, text }]);
    setTimeout(
      () => setToasts((list) => list.filter((x) => x.id !== id)),
      kind === "error" ? 6000 : 2600,
    );
  }, []);
  return { toasts, show };
}

const ICONS = {
  success: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />,
  error: <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />,
  info: <Info className="h-4 w-4 shrink-0 text-indigo-300" />,
};

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-[80] flex flex-col items-center gap-2 px-4">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pop-in flex max-w-md items-start gap-2 rounded-2xl border border-white/10 bg-zinc-900/90 px-4 py-2.5 text-sm text-white shadow-2xl backdrop-blur-xl"
        >
          {ICONS[toast.kind]}
          <span className="break-words">{toast.text}</span>
        </div>
      ))}
    </div>
  );
}
