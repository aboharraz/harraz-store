import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
interface ToastItem { id: number; message: string; tone: string; duration: number }
export interface ToastInput { message: string; tone?: string; duration?: number }
interface ToastValue { push: (toast: ToastInput) => number; dismiss: (id: number) => void }
import "./Toast.css";
const ToastContext = createContext<ToastValue | null>(null);
// Toasts: polite live region, auto-dismiss with pause-on-hover, manual close. Errors use role=alert.
export function ToastProvider({ children, closeLabel = "Close" }: { children: ReactNode; closeLabel?: string }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) { window.clearTimeout(timer); timers.current.delete(id); }
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);
  const push = useCallback(({ message, tone = "success", duration = 4500 }: ToastInput) => {
    idRef.current += 1;
    const id = idRef.current;
    setToasts((list) => [...list.slice(-3), { id, message, tone, duration }]);
    if (duration > 0) timers.current.set(id, window.setTimeout(() => dismiss(id), duration));
    return id;
  }, [dismiss]);
  const pause = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) { window.clearTimeout(timer); timers.current.delete(id); }
  }, []);
  const resume = useCallback((toast: ToastItem) => {
    if (toast.duration > 0 && !timers.current.has(toast.id)) {
      timers.current.set(toast.id, window.setTimeout(() => dismiss(toast.id), toast.duration));
    }
  }, [dismiss]);
  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"} onMouseEnter={() => pause(toast.id)} onMouseLeave={() => resume(toast)} onFocus={() => pause(toast.id)} onBlur={() => resume(toast)}>
            <span>{toast.message}</span>
            <button type="button" className="toast-close" onClick={() => dismiss(toast.id)} aria-label={closeLabel}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
