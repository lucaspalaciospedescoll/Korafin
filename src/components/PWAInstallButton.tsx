import React, { useState } from "react";
import {
  CheckCircle2,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "compact" | "card" | "inline";
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "compact",
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);

  if (isInstalled) {
    if (variant === "card") {
      return (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-2">
          <div className="flex items-center gap-2 text-[#0F766E] font-semibold text-base">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <h3>App instalada</h3>
          </div>
          <p className="text-xs text-slate-500">
            Ya estás usando KORAFIN como aplicación instalada en este dispositivo.
          </p>
        </section>
      );
    }
    return null;
  }

  // On compact/inline header slots, only display when native install is ready or on iOS Safari
  if (variant !== "card" && !isInstallable && !isIOS) {
    return null;
  }

  const handleAction = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowInstructionsModal(true);
  };

  return (
    <>
      {variant === "card" ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
                <Smartphone className="w-4 h-4 text-[#0F766E] shrink-0" />
                <h3>Instalar la app</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Agregá KORAFIN a tu pantalla de inicio o escritorio para abrirla más rápido y consultar tus últimos movimientos sin conexión.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAction}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {isInstallable
                ? "Instalar KORAFIN"
                : isIOS
                ? "Cómo instalar en iPhone / iPad"
                : "Instalar la app"}
            </span>
          </button>
        </section>
      ) : variant === "inline" ? (
        <button
          type="button"
          onClick={handleAction}
          className="w-full min-h-[44px] px-4 rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/5 hover:bg-[#0F766E]/10 text-[#0F766E] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Instalar la app en este dispositivo</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleAction}
          aria-label="Instalar la app"
          className="min-h-[36px] lg:min-h-[44px] lg:w-full px-3 rounded-xl bg-[#0F766E]/10 hover:bg-[#0F766E]/15 text-[#0F766E] text-xs lg:text-sm font-semibold inline-flex items-center justify-center lg:justify-start gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Instalar app</span>
        </button>
      )}

      {showInstructionsModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setShowInstructionsModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-install-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {isIOS
                    ? "Instalar KORAFIN en iPhone o iPad"
                    : "Instalar KORAFIN en tu dispositivo"}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Seguí estos pasos para tener el acceso directo en tu pantalla principal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructionsModal(false)}
                aria-label="Cerrar instrucciones de instalación"
                className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#0F766E] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div className="space-y-1">
                    <p className="font-medium text-slate-900">
                      Abrí KORAFIN en Safari y tocá Compartir
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span>Tocá el ícono</span>
                      <Share className="w-3.5 h-3.5 text-[#0F766E] inline" />
                      <span>en la barra inferior o superior de Safari.</span>
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#0F766E] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div className="space-y-1">
                    <p className="font-medium text-slate-900">
                      Elegí &ldquo;Agregar a inicio&rdquo;
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span>Deslizá hacia abajo y tocá</span>
                      <PlusSquare className="w-3.5 h-3.5 text-[#0F766E] inline" />
                      <span>&ldquo;Agregar a inicio&rdquo;.</span>
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#0F766E] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div className="space-y-1">
                    <p className="font-medium text-slate-900">
                      Confirmá tocando &ldquo;Agregar&rdquo;
                    </p>
                    <p className="text-xs text-slate-500">
                      El ícono de KORAFIN aparecerá en tu pantalla de inicio en modo pantalla completa.
                    </p>
                  </div>
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm text-slate-700">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <p className="font-medium text-slate-900">En Android (Chrome)</p>
                  <p className="text-xs text-slate-500">
                    Tocá el menú <strong>⋮</strong> arriba a la derecha y seleccioná{" "}
                    <strong>&ldquo;Instalar aplicación&rdquo;</strong> o{" "}
                    <strong>&ldquo;Agregar a la pantalla principal&rdquo;</strong>.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                  <p className="font-medium text-slate-900">En computadora (Chrome o Edge)</p>
                  <p className="text-xs text-slate-500">
                    Hacé clic en el ícono de instalar en la barra de direcciones (a la derecha) o abrí el menú del navegador y elegí{" "}
                    <strong>&ldquo;Instalar KORAFIN&rdquo;</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowInstructionsModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
