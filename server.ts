import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("Falta configurar la clave de API de Gemini en los secretos del entorno.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isTimeoutError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : "";
  return (
    name === "AbortError" ||
    msg.includes("aborted") ||
    msg.includes("AbortError") ||
    msg.includes("timeout") ||
    msg.includes("ETIMEDOUT")
  );
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    isTimeoutError(err) ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

const FRIENDLY_KNOWN_ERRORS = new Set([
  "Falta configurar la clave de API de Gemini en los secretos del entorno.",
  "La respuesta del modelo no tuvo el formato esperado. Reintentá.",
]);

function formatFriendlyError(err: unknown, fallback: string): string {
  if (isTimeoutError(err)) {
    return "El servicio de interpretación tardó demasiado en responder. Reintentá en unos segundos.";
  }
  const raw = err instanceof Error ? err.message : "";
  if (FRIENDLY_KNOWN_ERRORS.has(raw)) {
    return raw;
  }
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand")) {
    return "El servicio de interpretación está con alta demanda temporal. Reintentá en unos segundos.";
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED")) {
    return "La clave de API de Gemini no es válida o no tiene permisos.";
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return "Se alcanzó temporalmente el límite de consultas. Esperá unos segundos y volvé a intentar.";
  }
  if (raw.toLowerCase().includes("entity too large") || raw.toLowerCase().includes("payload")) {
    return "El archivo o texto enviado supera el tamaño permitido.";
  }
  if (raw.toLowerCase().includes("unexpected token") || raw.toLowerCase().includes("not valid json")) {
    return "El cuerpo de la solicitud no tiene formato JSON válido.";
  }
  return fallback;
}

function getSupabaseServerConfig(): { url: string; anonKey: string } {
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  ).trim().replace(/\/+$/, "");
  const anonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();
  return { url, anonKey };
}

async function requireSupabaseAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  const token =
    typeof authHeader === "string" && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";

  if (!token) {
    res.status(401).json({ error: "Debés iniciar sesión para usar el registro por voz." });
    return;
  }

  const { url, anonKey } = getSupabaseServerConfig();
  if (!url || !anonKey) {
    res.status(503).json({
      error: "Faltan configurar las variables de Supabase en el servidor.",
    });
    return;
  }

  try {
    const authRes = await runWithTimeout(4500, (signal) =>
      fetch(`${url}/auth/v1/user`, {
        method: "GET",
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
        },
        signal,
      })
    );

    if (!authRes.ok) {
      res.status(401).json({
        error: "Tu sesión expiró o no es válida. Volvé a iniciar sesión.",
      });
      return;
    }

    next();
  } catch {
    res.status(503).json({
      error: "No pudimos validar tu sesión en este momento. Reintentá en unos segundos.",
    });
  }
}

async function runWithTimeout<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  app.post("/api/voice/transcribe", requireSupabaseAuth, async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: unknown;
        mimeType?: unknown;
      };

      if (
        typeof audioBase64 !== "string" ||
        !audioBase64 ||
        audioBase64.length > 10_000_000 ||
        typeof mimeType !== "string" ||
        mimeType.length > 64 ||
        !/^audio\/[a-z0-9.+-]+(;.*)?$/i.test(mimeType)
      ) {
        res.status(400).json({ error: "No se recibió audio válido para transcribir." });
        return;
      }

      const ai = getGeminiClient();
      const response = await withRetry(
        () =>
          runWithTimeout(14000, (abortSignal) =>
            ai.models.generateContent({
              model: "gemini-3.5-transcribe",
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: audioBase64,
                    },
                  },
                  {
                    text: "Transcribí exactamente en español lo que dice el audio sobre un gasto o ingreso personal. Devolvé solo la transcripción limpia sin comillas ni explicaciones.",
                  },
                ],
              },
              config: {
                abortSignal,
              },
            })
          ),
        1
      );

      const transcript = (response.text ?? "").trim();
      if (!transcript) {
        res.status(422).json({ error: "No pudimos detectar palabras claras en el audio. Probá de nuevo." });
        return;
      }

      res.json({ transcript });
    } catch (err: unknown) {
      res.status(isTimeoutError(err) ? 504 : 503).json({
        error: formatFriendlyError(err, "Error temporal al transcribir el audio."),
      });
    }
  });

  app.post("/api/voice/parse", requireSupabaseAuth, async (req, res) => {
    try {
      const { transcript, categories, cards, learnedHabits } = req.body as {
        transcript?: unknown;
        categories?: unknown;
        cards?: unknown;
        learnedHabits?: unknown;
      };

      if (typeof transcript !== "string" || !transcript.trim()) {
        res.status(400).json({ error: "Ingresá o dictá una frase para interpretar." });
        return;
      }

      const cleanTranscript = transcript.trim();
      if (cleanTranscript.length > 500) {
        res.status(400).json({ error: "La frase es demasiado larga (máximo 500 caracteres)." });
        return;
      }

      const safeCategories = Array.isArray(categories)
        ? (categories as Array<{ id?: unknown; name?: unknown; type?: unknown }>).slice(0, 60)
        : [];
      const safeCards = Array.isArray(cards)
        ? (cards as Array<{ id?: unknown; name?: unknown; bank?: unknown; last4?: unknown }>).slice(0, 20)
        : [];
      const safeHabits = Array.isArray(learnedHabits)
        ? (learnedHabits as Array<{ keyword?: unknown; categoryId?: unknown; cardId?: unknown }>).slice(0, 60)
        : [];

      const ai = getGeminiClient();

      const categoriesList = safeCategories
        .map((c) => `- id: "${String(c.id ?? "").slice(0, 64)}", nombre: "${String(c.name ?? "").slice(0, 60)}", tipo: "${String(c.type ?? "").slice(0, 16)}"`)
        .join("\n");

      const cardsList = safeCards
        .map((c) => `- id: "${String(c.id ?? "").slice(0, 64)}", tarjeta: "${String(c.name ?? "").slice(0, 60)} (${String(c.bank ?? "").slice(0, 40)} •••• ${String(c.last4 ?? "").slice(0, 4)})"`)
        .join("\n");

      const habitsList = safeHabits
        .map((h) => `- si menciona "${String(h.keyword ?? "").slice(0, 60)}" -> categoryId "${String(h.categoryId ?? "").slice(0, 64)}"${h.cardId ? `, cardId "${String(h.cardId).slice(0, 64)}"` : ""}`)
        .join("\n");

      const systemInstruction = `Sos el intérprete financiero de KORAFIN, una app de finanzas compartidas para parejas en español.
Analizá el texto dictado por el usuario y devolvé los datos estructurados del movimiento.
Priorizá siempre los hábitos aprendidos de la pareja si coincide alguna palabra clave o comercio.
Si el usuario menciona cuotas (por ejemplo "en 6 cuotas", "3 pagos"), devolvé el número de cuotas y el monto TOTAL de la compra (si dice "6 cuotas de 10000", el monto total es 60000; si dice "gasté 90000 en 6 cuotas", el monto total es 90000).
Si no menciona tarjeta o dice efectivo/débito/transferencia, devolvé cardId vacío "".
Si es un ingreso (sueldo, cobro, transferencia recibida, reintegro), type debe ser "ingreso" y cardId "".
Elegí el categoryId más exacto de la lista provista.`;

      const prompt = `Frase del usuario: "${cleanTranscript}"

Categorías disponibles:
${categoriesList}

Tarjetas disponibles:
${cardsList}

Hábitos de consumo aprendidos de la pareja:
${habitsList || "(Sin hábitos registrados aún)"}`;

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            description: 'Debe ser "gasto" o "ingreso".',
          },
          amount: {
            type: Type.NUMBER,
            description: "Monto total numérico en pesos/moneda local, sin símbolos.",
          },
          description: {
            type: Type.STRING,
            description: "Descripción breve y clara del movimiento.",
          },
          merchant: {
            type: Type.STRING,
            description: "Nombre corto del comercio o concepto clave para aprender hábitos.",
          },
          categoryId: {
            type: Type.STRING,
            description: "ID exacto de la categoría elegida.",
          },
          cardId: {
            type: Type.STRING,
            description: "ID exacto de la tarjeta si se pagó con tarjeta de crédito, o cadena vacía si fue efectivo/débito/ingreso.",
          },
          installments: {
            type: Type.INTEGER,
            description: "Cantidad de cuotas (1 si fue en un pago o ingreso).",
          },
          appliedHabit: {
            type: Type.BOOLEAN,
            description: "true si se aplicó un hábito aprendido de la pareja.",
          },
        },
        required: ["type", "amount", "description", "merchant", "categoryId", "cardId", "installments", "appliedHabit"],
      };

      let response;
      try {
        response = await runWithTimeout(8500, (abortSignal) =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: "application/json",
              responseSchema,
              abortSignal,
            },
          })
        );
      } catch (primaryErr) {
        if (!isTransientError(primaryErr)) {
          throw primaryErr;
        }
        // Fallback immediately to gemini-3.5-flash-lite if primary is slow or returns 503/429
        response = await runWithTimeout(10000, (abortSignal) =>
          ai.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: "application/json",
              responseSchema,
              abortSignal,
            },
          })
        );
      }

      const raw = (response.text ?? "{}").trim();
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new Error("La respuesta del modelo no tuvo el formato esperado. Reintentá.");
      }

      const safeDraft = {
        type: parsed.type === "ingreso" ? "ingreso" : "gasto",
        amount:
          typeof parsed.amount === "number" && Number.isFinite(parsed.amount) && parsed.amount >= 0
            ? parsed.amount
            : 0,
        description:
          typeof parsed.description === "string"
            ? parsed.description.trim().slice(0, 160)
            : cleanTranscript.slice(0, 160),
        merchant:
          typeof parsed.merchant === "string"
            ? parsed.merchant.trim().slice(0, 80)
            : "",
        categoryId: typeof parsed.categoryId === "string" ? parsed.categoryId : "",
        cardId: typeof parsed.cardId === "string" && parsed.cardId ? parsed.cardId : null,
        installments:
          typeof parsed.installments === "number" && Number.isFinite(parsed.installments)
            ? Math.max(1, Math.min(36, Math.round(parsed.installments)))
            : 1,
        appliedHabit: Boolean(parsed.appliedHabit),
      };

      res.json(safeDraft);
    } catch (err: unknown) {
      const status = isTimeoutError(err) ? 504 : isTransientError(err) ? 503 : 500;
      res.status(status).json({
        error: formatFriendlyError(err, "No pudimos interpretar la frase automáticamente."),
      });
    }
  });

  app.get("/api/config", (_req, res) => {
    const supabaseUrl = (
      process.env.VITE_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      ""
    ).trim();
    const supabaseAnonKey = (
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ""
    ).trim();

    res.json({ supabaseUrl, supabaseAnonKey });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Ruta de API no encontrada." });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api/")) {
        const message =
          err instanceof Error && err.message
            ? formatFriendlyError(err, "Error al procesar la solicitud.")
            : "Error al procesar la solicitud.";
        res.status(400).json({ error: message });
        return;
      }
      next(err);
    }
  );

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("sw.js") || filePath.endsWith("registerSW.js")) {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KORAFIN server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
