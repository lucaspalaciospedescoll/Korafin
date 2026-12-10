import React, { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { getSupabaseClient, isSupabaseReady } from "../lib/supabase";
import { translateSupabaseError } from "../services/korafinDb";
import { PWAInstallButton } from "./PWAInstallButton";

interface AuthScreenProps {
  onAuthenticated: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const supabaseReady = isSupabaseReady();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(
        "Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en los secretos del proyecto (Settings > Secrets)."
      );
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || trimmedEmail.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Ingresá un correo electrónico válido.");
      return;
    }

    if (password.length < 6 || password.length > 128) {
      setError("La contraseña debe tener entre 6 y 128 caracteres.");
      return;
    }

    if (mode === "register" && (name.trim().length < 2 || name.trim().length > 80)) {
      setError("Ingresá tu nombre (entre 2 y 80 caracteres) para crear tu cuenta.");
      return;
    }

    setIsLoading(true);
    try {
      if (mode === "login") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          throw signInError;
        }
        onAuthenticated();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              nombre: name.trim(),
            },
          },
        });
        if (signUpError) {
          throw signUpError;
        }

        if (data.session) {
          onAuthenticated();
        } else {
          setInfoMessage(
            "Cuenta creada. Revisá tu bandeja de correo para confirmar tu email y luego iniciá sesión."
          );
          setMode("login");
        }
      }
    } catch (err: unknown) {
      setError(
        translateSupabaseError(err, "No pudimos completar la autenticación.")
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:grid lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-5 bg-white border-r border-slate-200 p-12 flex-col justify-between">
        <div>
          <span className="text-xl font-bold tracking-tight text-slate-900">
            KORAFIN
          </span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
            Finanzas claras para dos, sin planillas ni discusiones a fin de mes.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Registrá gastos por voz en segundos, controlá el cierre de tus tarjetas y mirá siempre cuánto dinero real queda disponible hasta el próximo sueldo.
          </p>
          <div className="pt-4 border-t border-slate-200 grid grid-cols-2 gap-6 text-sm">
            <div>
              <p className="font-semibold text-slate-900">Voz y hábitos</p>
              <p className="text-slate-500 mt-1">
                Aprende cómo categorizan sus compras cotidianas.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-900">Cuotas futuras</p>
              <p className="text-slate-500 mt-1">
                Proyección automática según cierre y vencimiento.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Autenticación y datos compartidos protegidos por hogar en Supabase.
        </p>
      </div>

      <div className="flex-1 lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="mb-6 lg:hidden">
            <span className="text-lg font-bold tracking-tight text-slate-900">
              KORAFIN
            </span>
            <p className="text-sm text-slate-500 mt-1">
              Finanzas compartidas para parejas
            </p>
          </div>

          {!supabaseReady && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Faltan las variables <code className="font-mono">VITE_SUPABASE_URL</code> y{" "}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> en Settings &gt; Secrets para conectar con tu proyecto Supabase.
              </span>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
                setInfoMessage(null);
              }}
              className={`flex-1 min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <h2 className="text-xl font-semibold text-slate-900 mb-1">
            {mode === "login"
              ? "Bienvenido de nuevo"
              : "Creá tu cuenta en KORAFIN"}
          </h2>
          <p className="text-sm text-slate-500 mb-6">
            {mode === "login"
              ? "Ingresá con tu correo para ver el panel del hogar."
              : "Se creará un hogar limpio que después podés compartir con tu pareja."}
          </p>

          {infoMessage && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/10 px-3.5 py-3 text-sm text-[#0F766E]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === "register" && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Tu nombre
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Sofía Morales"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                    disabled={isLoading}
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  maxLength={120}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pareja@correo.com"
                  className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  disabled={isLoading}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  maxLength={128}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full min-h-[44px] pl-10 pr-11 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? "Ocultar contraseña" : "Ver contraseña"
                  }
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[48px] mt-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {mode === "login" ? "Ingresando..." : "Creando cuenta..."}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === "login" ? "Ingresar al panel" : "Crear cuenta"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-4">
            <PWAInstallButton variant="inline" />
          </div>
        </div>
      </div>
    </div>
  );
};
