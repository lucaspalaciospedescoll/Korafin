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

function formatFriendlyError(err: unknown, fallback: string): string {
  if (isTimeoutError(err)) {
    return "El servicio de interpretación tardó demasiado en responder. Reintentá en unos segundos.";
  }
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes("503") || raw.includes("UNAVAILABLE") || raw.includes("high demand")) {
    return "El servicio de interpretación está con alta demanda temporal. Reintentá en unos segundos.";
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED")) {
    return "La clave de API de Gemini no es válida o no tiene permisos.";
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return "Se alcanzó temporalmente el límite de consultas. Esperá unos segundos y volvé a intentar.";
  }
  if (raw.trim().startsWith("{") || raw.trim().startsWith("<")) {
    return fallback;
  }
  return raw;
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

  app.post("/api/voice/transcribe", async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || !mimeType) {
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

  app.post("/api/voice/parse", async (req, res) => {
    try {
      const { transcript, categories, cards, learnedHabits } = req.body as {
        transcript?: string;
        categories?: Array<{ id: string; name: string; type: string }>;
        cards?: Array<{ id: string; name: string; bank: string; last4: string }>;
        learnedHabits?: Array<{ keyword: string; categoryId: string; cardId?: string | null }>;
      };

      if (!transcript || !transcript.trim()) {
        res.status(400).json({ error: "Ingresá o dictá una frase para interpretar." });
        return;
      }

      const ai = getGeminiClient();

      const categoriesList = (categories ?? [])
        .map((c) => `- id: "${c.id}", nombre: "${c.name}", tipo: "${c.type}"`)
        .join("\n");

      const cardsList = (cards ?? [])
        .map((c) => `- id: "${c.id}", tarjeta: "${c.name} (${c.bank} •••• ${c.last4})"`)
        .join("\n");

      const habitsList = (learnedHabits ?? [])
        .map((h) => `- si menciona "${h.keyword}" -> categoryId "${h.categoryId}"${h.cardId ? `, cardId "${h.cardId}"` : ""}`)
        .join("\n");

      const systemInstruction = `Sos el intérprete financiero de KORAFIN, una app de finanzas compartidas para parejas en español.
Analizá el texto dictado por el usuario y devolvé los datos estructurados del movimiento.
Priorizá siempre los hábitos aprendidos de la pareja si coincide alguna palabra clave o comercio.
Si el usuario menciona cuotas (por ejemplo "en 6 cuotas", "3 pagos"), devolvé el número de cuotas y el monto TOTAL de la compra (si dice "6 cuotas de 10000", el monto total es 60000; si dice "gasté 90000 en 6 cuotas", el monto total es 90000).
Si no menciona tarjeta o dice efectivo/débito/transferencia, devolvé cardId vacío "".
Si es un ingreso (sueldo, cobro, transferencia recibida, reintegro), type debe ser "ingreso" y cardId "".
Elegí el categoryId más exacto de la lista provista.`;

      const prompt = `Frase del usuario: "${transcript.trim()}"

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
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error("La respuesta del modelo no tuvo el formato esperado. Reintentá.");
      }

      res.json(parsed);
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
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KORAFIN server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
