import { useEffect, useState } from "react";

interface Toast {
  id: number;
  message: string;
}

let _seq = 0;

export function showToast(message: string) {
  window.dispatchEvent(
    new CustomEvent("snap:toast", { detail: { message } }),
  );
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    function onToast(e: Event) {
      const { message } = (e as CustomEvent<{ message: string }>).detail;
      const id = ++_seq;
      setToasts((prev) => [...prev, { id, message }]);
      setTimeout(
        () => setToasts((prev) => prev.filter((t) => t.id !== id)),
        2200,
      );
    }
    window.addEventListener("snap:toast", onToast);
    return () => window.removeEventListener("snap:toast", onToast);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toaster">
      {toasts.map((t) => (
        <div key={t.id} className="toaster__item">
          {t.message}
        </div>
      ))}
    </div>
  );
}
