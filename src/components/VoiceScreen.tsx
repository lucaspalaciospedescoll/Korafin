import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { getSupabaseClient } from "../lib/supabase";
import type {
  Card,
  Category,
  LearnedHabit,
  Transaction,
  TransactionType,
  VoiceParsedDraft,
} from "../types";
import { formatCurrency, matchLearnedHabit, toIsoDate } from "../utils/finance";

interface VoiceScreenProps {
  categories: Category[];
  cards: Card[];
  learnedHabits: LearnedHabit[];
  activeMember: string;
  onSaveTransaction: (
    tx: Omit<Transaction, "id">,
    learnHabit?: { keyword: string; categoryId: string; cardId: string | null }
  ) => Promise<void>;
  onDone: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const SAMPLE_PHRASES = [
  "Gasté 52000 en Carrefour con Visa",
  "Compré cafetera en 6 cuotas de 35000 con Mastercard",
  "Gasté 18500 en Café Martínez",
  "Cobré 240000 de honorarios freelance",
];

export const VoiceScreen: React.FC<VoiceScreenProps> = ({
  categories,
  cards,
  learnedHabits,
  activeMember,
  onSaveTransaction,
  onDone,
}) => {
  const defaultExpenseCatId =
    categories.find((c) => c.name.toLowerCase() === "otros")?.id ??
    categories.find((c) => c.type !== "ingreso")?.id ??
    categories[0]?.id ??
    "";

  const defaultIncomeCatId =
    categories.find((c) => c.name.toLowerCase().includes("sueldo"))?.id ??
    categories.find((c) => c.type === "ingreso")?.id ??
    defaultExpenseCatId;

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hasParsedDraft, setHasParsedDraft] = useState(false);

  const [txType, setTxType] = useState<TransactionType>("gasto");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [merchant, setMerchant] = useState("");
  const [categoryId, setCategoryId] = useState(defaultExpenseCatId);
  const [cardId, setCardId] = useState<string>("");
  const [installments, setInstallments] = useState("1");
  const [date, setDate] = useState(toIsoDate(new Date()));
  const [appliedHabitLabel, setAppliedHabitLabel] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const applyDraftToForm = (draft: VoiceParsedDraft, sourceText: string) => {
    setTxType(draft.type);
    setAmount(draft.amount > 0 ? String(Math.round(draft.amount)) : "");
    setDescription(draft.description || "");
    setMerchant(draft.merchant || "");

    const validCategoryIds = new Set(categories.map((c) => c.id));
    const fallbackCat =
      draft.type === "ingreso" ? defaultIncomeCatId : defaultExpenseCatId;
    setCategoryId(
      validCategoryIds.has(draft.categoryId) ? draft.categoryId : fallbackCat
    );

    const validCardIds = new Set(cards.map((c) => c.id));
    setCardId(
      draft.type === "ingreso" || !draft.cardId || !validCardIds.has(draft.cardId)
        ? ""
        : draft.cardId
    );
    setInstallments(String(Math.max(1, draft.installments || 1)));

    const matched = matchLearnedHabit(
      `${draft.merchant} ${draft.description} ${sourceText}`,
      learnedHabits
    );
    if (draft.appliedHabit || matched) {
      const catName =
        categories.find((c) => c.id === (matched?.categoryId || draft.categoryId))
          ?.name ?? "";
      setAppliedHabitLabel(
        matched
          ? `Categoría "${catName}" aplicada por hábito aprendido ("${matched.keyword}").`
          : `Categorización automática aplicada.`
      );
    } else {
      setAppliedHabitLabel(null);
    }

    setHasParsedDraft(true);
  };

  const readJsonSafely = async <T,>(
    response: Response,
    fallbackError: string
  ): Promise<T> => {
    const rawText = await response.text();
    let data: (T & { error?: string }) | null = null;

    if (rawText.trim()) {
      try {
        data = JSON.parse(rawText) as T & { error?: string };
      } catch {
        if (response.status === 404) {
          throw new Error(
            "El servicio de voz no respondió en esta URL (404). Si estás en la URL publicada, republicá la app e intentá de nuevo."
          );
        }
        throw new Error(
          "El servidor tardó demasiado o devolvió una respuesta no válida. Reintentá en unos segundos."
        );
      }
    }

    if (!response.ok) {
      throw new Error(data?.error || fallbackError);
    }

    if (!data) {
      throw new Error(fallbackError);
    }

    return data;
  };

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    return headers;
  };

  const interpretTranscript = async (textToParse: string) => {
    const cleanText = textToParse.trim();
    if (!cleanText) {
      setError("Ingresá o dictá un gasto o ingreso antes de interpretar.");
      return;
    }
    if (cleanText.length > 500) {
      setError("La frase es demasiado larga (máximo 500 caracteres).");
      return;
    }

    setError(null);
    setIsParsing(true);
    setSaveSuccess(false);

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 24000);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/voice/parse", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          transcript: cleanText,
          categories,
          cards,
          learnedHabits,
        }),
      });

      const data = await readJsonSafely<VoiceParsedDraft>(
        response,
        "No se pudo interpretar el texto."
      );

      applyDraftToForm(data, cleanText);
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      const message = isAbort
        ? "La interpretación tardó demasiado en responder. Reintentá en unos segundos."
        : err instanceof Error
          ? err.message
          : "No pudimos interpretar automáticamente la frase.";
      setError(`${message} Podés completar o ajustar los campos manualmente abajo.`);
      setDescription(cleanText.slice(0, 160));
      setCategoryId(defaultExpenseCatId);
      setHasParsedDraft(true);
    } finally {
      window.clearTimeout(timer);
      setIsParsing(false);
    }
  };

  const startFallbackAudioRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 500) {
          setError("El audio fue demasiado corto. Probá hablar de nuevo.");
          return;
        }

        setIsTranscribing(true);
        setError(null);
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 24000);

        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result || "");
              resolve(result.split(",")[1] || "");
            };
            reader.onerror = () => reject(new Error("Error leyendo el audio."));
            reader.readAsDataURL(blob);
          });

          const headers = await getAuthHeaders();
          const res = await fetch("/api/voice/transcribe", {
            method: "POST",
            headers,
            signal: controller.signal,
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const data = await readJsonSafely<{ transcript: string }>(
            res,
            "Error al transcribir el audio."
          );

          setTranscript(data.transcript);
          setIsTranscribing(false);
          await interpretTranscript(data.transcript);
        } catch (err: unknown) {
          setIsTranscribing(false);
          const isAbort = err instanceof Error && err.name === "AbortError";
          setError(
            isAbort
              ? "La transcripción tardó demasiado en responder. Reintentá en unos segundos."
              : err instanceof Error
                ? err.message
                : "No se pudo transcribir el audio."
          );
        } finally {
          window.clearTimeout(timer);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setError(null);
    } catch {
      setIsRecording(false);
      setError(
        "No pudimos acceder al micrófono. Verificá los permisos del navegador o escribí/elegí una frase abajo."
      );
    }
  };

  const handleToggleMic = () => {
    setError(null);
    setSaveSuccess(false);

    if (isRecording) {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.lang = "es-AR";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event) => {
          const spoken = event.results?.[0]?.[0]?.transcript ?? "";
          setTranscript(spoken);
          setIsRecording(false);
          if (spoken.trim()) {
            void interpretTranscript(spoken);
          }
        };

        recognition.onerror = (ev) => {
          setIsRecording(false);
          if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
            setError(
              "El navegador bloqueó el acceso al micrófono. Habilitalo o escribí tu gasto abajo."
            );
          } else {
            void startFallbackAudioRecording();
          }
        };

        recognition.onend = () => {
          setIsRecording(false);
        };

        recognitionRef.current = recognition;
        setIsRecording(true);
        recognition.start();
        return;
      } catch {
        // Fallback to MediaRecorder
      }
    }

    void startFallbackAudioRecording();
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 999999999) {
      setError("Ingresá un monto válido mayor a cero (hasta $999.999.999).");
      return;
    }

    const cleanDesc = description.trim();
    if (!cleanDesc || cleanDesc.length > 160) {
      setError("Ingresá una descripción válida (entre 1 y 160 caracteres).");
      return;
    }

    if (!categoryId || !filteredCategories.some((c) => c.id === categoryId)) {
      setError("Seleccioná una categoría válida.");
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00`).getTime())) {
      setError("Ingresá una fecha válida.");
      return;
    }

    const parsedInstallments =
      txType === "gasto" && cardId
        ? Math.max(1, Math.min(36, Number(installments) || 1))
        : 1;

    const cleanMerchant = merchant.trim().slice(0, 80);
    const cleanKeyword = (cleanMerchant || cleanDesc).trim().toLowerCase();

    setIsSaving(true);
    try {
      await onSaveTransaction(
        {
          type: txType,
          amount: Math.round(parsedAmount * 100) / 100,
          description: cleanDesc,
          merchant: cleanMerchant || cleanDesc.slice(0, 80),
          categoryId,
          cardId: txType === "gasto" && cardId ? cardId : null,
          installments: parsedInstallments,
          date,
          authorName: activeMember,
          fromVoice: true,
          learnedHabitUsed: Boolean(appliedHabitLabel),
        },
        cleanKeyword.length >= 3
          ? {
              keyword: cleanKeyword,
              categoryId,
              cardId: txType === "gasto" && cardId ? cardId : null,
            }
          : undefined
      );

      setSaveSuccess(true);
      window.setTimeout(() => {
        onDone();
      }, 650);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "No pudimos guardar el movimiento en Supabase."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setTranscript("");
    setHasParsedDraft(false);
    setError(null);
    setAppliedHabitLabel(null);
    setSaveSuccess(false);
  };

  const filteredCategories = categories.filter(
    (c) => c.type === "ambos" || c.type === txType
  );

  const numericAmount = Number(amount) || 0;
  const numericInstallments = Math.max(1, Number(installments) || 1);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
          Registrar por voz
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Dictá un gasto o ingreso en lenguaje natural. KORAFIN detecta monto, cuotas, tarjeta y aprende tus categorías.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <button
            type="button"
            onClick={handleToggleMic}
            disabled={isTranscribing || isParsing || isSaving}
            aria-label={isRecording ? "Detener grabación" : "Iniciar dictado por voz"}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
              isRecording
                ? "bg-red-600 text-white ring-8 ring-red-100"
                : "bg-[#0F766E] hover:bg-[#0D655E] text-white"
            } disabled:opacity-60`}
          >
            {isTranscribing || isParsing ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : isRecording ? (
              <MicOff className="w-8 h-8" />
            ) : (
              <Mic className="w-8 h-8" />
            )}
          </button>

          <p className="mt-4 text-sm font-medium text-slate-900">
            {isRecording
              ? "Escuchando... Tocá para detener"
              : isTranscribing
              ? "Transcribiendo audio..."
              : isParsing
              ? "Interpretando movimiento..."
              : "Tocá el micrófono para dictar"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ejemplo: &ldquo;Gasté 48 mil en Carrefour con Visa&rdquo; o &ldquo;Compré tele en 6 cuotas&rdquo;
          </p>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-100 space-y-3">
          <label
            htmlFor="voice-transcript"
            className="block text-sm font-medium text-slate-700"
          >
            Texto interpretado
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="voice-transcript"
              type="text"
              maxLength={500}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Acá aparece lo que dictaste, o podés escribirlo..."
              className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              disabled={isParsing || isTranscribing || isSaving}
            />
            <button
              type="button"
              onClick={() => void interpretTranscript(transcript)}
              disabled={isParsing || isTranscribing || isSaving || !transcript.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {isParsing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analizando...</span>
                </>
              ) : (
                <span>Interpretar</span>
              )}
            </button>
          </div>

          <div className="pt-2">
            <p className="text-xs text-slate-400 mb-2">Frases rápidas de prueba:</p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => {
                    setTranscript(phrase);
                    void interpretTranscript(phrase);
                  }}
                  disabled={isParsing || isTranscribing || isSaving}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs text-slate-700 text-left transition-colors cursor-pointer"
                >
                  &ldquo;{phrase}&rdquo;
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {saveSuccess && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#0F766E]/30 bg-[#0F766E]/10 px-4 py-3.5 text-sm font-medium text-[#0F766E]">
          <Check className="w-4 h-4 shrink-0" />
          <span>Movimiento guardado en Supabase y hábito actualizado. Volviendo al inicio...</span>
        </div>
      )}

      {hasParsedDraft && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Confirmar edición
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Revisá los datos antes de guardar como {activeMember}.
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          </div>

          {appliedHabitLabel && (
            <div className="mb-5 flex items-center gap-2 text-xs text-[#0F766E] bg-[#0F766E]/5 border border-[#0F766E]/20 rounded-xl px-3.5 py-2.5">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{appliedHabitLabel}</span>
            </div>
          )}

          <form onSubmit={handleConfirmSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              {(["gasto", "ingreso"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTxType(t);
                    if (t === "ingreso") {
                      setCardId("");
                      setInstallments("1");
                      setCategoryId(defaultIncomeCatId);
                    } else {
                      setCategoryId(defaultExpenseCatId);
                    }
                  }}
                  className={`min-h-[44px] rounded-lg text-sm font-medium capitalize transition-colors cursor-pointer ${
                    txType === t
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="draft-amount" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Monto total ($)
                </label>
                <input
                  id="draft-amount"
                  type="number"
                  min="1"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Ej. 52000"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              <div>
                <label htmlFor="draft-category" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Categoría
                </label>
                <select
                  id="draft-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                >
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="draft-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Descripción
                </label>
                <input
                  id="draft-desc"
                  type="text"
                  maxLength={160}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Compra semanal Carrefour"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              <div>
                <label htmlFor="draft-merchant" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Comercio o palabra clave (para aprender hábito)
                </label>
                <input
                  id="draft-merchant"
                  type="text"
                  maxLength={80}
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="Ej. Carrefour"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>
            </div>

            {txType === "gasto" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="draft-card" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Medio de pago
                  </label>
                  <select
                    id="draft-card"
                    value={cardId}
                    onChange={(e) => {
                      setCardId(e.target.value);
                      if (!e.target.value) setInstallments("1");
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  >
                    <option value="">Contado / Débito / Transferencia</option>
                    {cards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.bank} {card.name} ••{card.last4}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="draft-installments" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Cuotas
                  </label>
                  <select
                    id="draft-installments"
                    value={installments}
                    onChange={(e) => setInstallments(e.target.value)}
                    disabled={!cardId}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-900 bg-white disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  >
                    {[1, 2, 3, 6, 9, 12, 18, 24].map((q) => (
                      <option key={q} value={String(q)}>
                        {q === 1 ? "1 pago" : `${q} cuotas`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="draft-date" className="block text-sm font-medium text-slate-700 mb-1.5">
                Fecha
              </label>
              <input
                id="draft-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full sm:w-56 min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base sm:text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            {txType === "gasto" && cardId && numericInstallments > 1 && numericAmount > 0 && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                Se proyectarán{" "}
                <span className="font-semibold font-mono-tabular">
                  {numericInstallments} cuotas de {formatCurrency(numericAmount / numericInstallments)}
                </span>{" "}
                calculadas automáticamente según la fecha de cierre de la tarjeta.
              </p>
            )}

            <button
              type="submit"
              disabled={saveSuccess || isSaving}
              className="w-full min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSaving ? "Guardando..." : "Confirmar y guardar movimiento"}</span>
            </button>
          </form>
        </section>
      )}
    </div>
  );
};
