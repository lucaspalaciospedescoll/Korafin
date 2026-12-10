import React from "react";
import {
  ArrowLeftRight,
  CreditCard,
  LayoutDashboard,
  Mic,
  Settings,
} from "lucide-react";
import type { ScreenId, UserProfile } from "../types";
import { PWAInstallButton } from "./PWAInstallButton";

interface LayoutShellProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  profile: UserProfile;
  children: React.ReactNode;
}

const SCREEN_TITLES: Record<ScreenId, string> = {
  dashboard: "Inicio",
  movimientos: "Movimientos",
  voz: "Registrar por voz",
  tarjetas: "Tarjetas",
  configuracion: "Configuración",
};

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeScreen,
  onNavigate,
  profile,
  children,
}) => {
  const navItems: Array<{
    id: ScreenId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "dashboard", label: "Inicio", icon: LayoutDashboard },
    { id: "movimientos", label: "Movimientos", icon: ArrowLeftRight },
    { id: "voz", label: "Voz", icon: Mic },
    { id: "tarjetas", label: "Tarjetas", icon: CreditCard },
    { id: "configuracion", label: "Ajustes", icon: Settings },
  ];

  const firstSelfName = profile.name.split(" ")[0] || "Usuario";
  const firstPartnerName = profile.partnerName.split(" ")[0] || "";

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 px-5 py-6 justify-between">
        <div>
          <div className="px-2 mb-8">
            <button
              type="button"
              onClick={() => onNavigate("dashboard")}
              className="text-xl font-bold tracking-tight text-slate-900 cursor-pointer"
            >
              KORAFIN
            </button>
            <p className="text-xs text-slate-500 mt-1 truncate">
              {firstPartnerName
                ? `${firstSelfName} & ${firstPartnerName}`
                : profile.hogarNombre}
            </p>
          </div>

          <nav className="space-y-1" aria-label="Navegación principal">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`w-full min-h-[44px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-[#0F766E]/10 text-[#0F766E]"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span>
                    {item.id === "voz"
                      ? "Registrar voz"
                      : item.id === "configuracion"
                      ? "Configuración"
                      : item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <PWAInstallButton variant="compact" />
          <div className="pt-4 border-t border-slate-200 px-1">
            <p className="text-xs font-medium text-slate-900 truncate">
              {profile.name}
            </p>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {profile.role === "admin" ? "Administrador del hogar" : "Integrante del hogar"}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Top Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onNavigate("dashboard")}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          KORAFIN
        </button>

        <h1 className="text-sm font-semibold text-slate-700 truncate">
          {SCREEN_TITLES[activeScreen]}
        </h1>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="compact" />
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            {firstSelfName}
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (64px) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeScreen === item.id;
            const isVoice = item.id === "voz";

            if (isVoice) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate("voz")}
                  aria-label="Registrar por voz"
                  className="flex flex-col items-center justify-center min-h-[48px] cursor-pointer"
                >
                  <span
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-transform active:scale-95 ${
                      isActive
                        ? "bg-slate-900 text-white"
                        : "bg-[#0F766E] text-white"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isActive ? "text-[#0F766E]" : "text-slate-500"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
