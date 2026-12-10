import React from "react";
import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 bg-slate-900 text-white border border-slate-700 rounded-xl px-4 py-3 shadow-lg flex items-center gap-3 text-xs sm:text-sm"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>
        Sin conexión — Podés consultar tus últimos datos guardados. Para guardar cambios necesitás internet.
      </span>
    </div>
  );
};
