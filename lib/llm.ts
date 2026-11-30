export type LLMProvider = "gemini" | "openai" | "groq";

export interface JSONSchemaProperty {
  type: string;
  description?: string;
  enum?: string[];
  items?: JSONSchemaProperty;
  properties?: Record<string, JSONSchemaProperty>;
  required?: string[];
}

export class LLMError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = "LLMError";
    this.code = code;
    this.status = status;
  }
}

const CHAT_TIMEOUT_MS = 20_000;
const AUDIO_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 1_200;

export const SUPPORTED_GEMINI_AUDIO_MIMES: Record<string, string> = {
  "audio/mp3": "audio/mp3",
  "audio/mpeg": "audio/mp3",
  "audio/wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/ogg": "audio/ogg",
  "audio/flac": "audio/flac",
  "audio/aac": "audio/aac",
};

const MIME_TO_EXT: Record<string, string> = {
  "audio/mp3": "mp3",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
};

export function getProvider(): LLMProvider {
  const raw = (process.env.LLM_PROVIDER || "gemini").trim().toLowerCase();
  if (raw === "openai" || raw === "groq" || raw === "gemini") return raw;
  return "gemini";
}

export function getModel(): string {
  const provider = getProvider();
  if (provider === "openai") return (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();
  if (provider === "groq") return (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim();
  return (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
}

function getApiKey(provider: LLMProvider): string {
  if (provider === "openai") return (process.env.OPENAI_API_KEY || "").trim();
  if (provider === "groq") return (process.env.GROQ_API_KEY || "").trim();
  return (process.env.GEMINI_API_KEY || "").trim();
}

export function isConfigured(): boolean {
  return getApiKey(getProvider()).length > 0;
}

function sanitizeMessage(msg: string, key: string): string {
  if (!key) return msg;
  return msg.split(key).join("[REDACTED]");
}

function normalizeMime(mime?: string): string {
  if (!mime) return "";
  return mime.split(";")[0].trim().toLowerCase();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  apiKeyToRedact: string
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);

      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt === 0) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
    }
  }

  const rawMsg = lastError instanceof Error ? lastError.message : "Lỗi kết nối tới dịch vụ AI";
  const isAbort = lastError instanceof Error && lastError.name === "AbortError";
  throw new LLMError(
    isAbort ? "Yêu cầu tới dịch vụ AI bị quá thời gian (timeout)." : sanitizeMessage(rawMsg, apiKeyToRedact),
    isAbort ? "TIMEOUT" : "NETWORK_ERROR"
  );
}

function stripMarkdownJsonFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }
  return trimmed;
}

async function geminiChatJSON<T>(
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty
): Promise<T> {
  const apiKey = getApiKey("gemini");
  if (!apiKey) {
    throw new LLMError("Chưa cấu hình GEMINI_API_KEY.", "NOT_CONFIGURED");
  }
  const model = getModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const buildBody = (includeThinkingConfig: boolean, includeSchema: boolean) => {
    const generationConfig: Record<string, unknown> = {
      temperature: 0,
      responseMimeType: "application/json",
    };
    if (includeSchema && responseSchema) {
      generationConfig.responseSchema = responseSchema;
    }
    if (includeThinkingConfig) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    return JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig,
    });
  };

  let res = await fetchWithTimeoutAndRetry(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: buildBody(true, Boolean(responseSchema)),
    },
    CHAT_TIMEOUT_MS,
    apiKey
  );

  // Nếu model không hỗ trợ thinkingConfig hoặc responseSchema, thử bỏ tham số đó
  if (res.status === 400) {
    res = await fetchWithTimeoutAndRetry(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: buildBody(false, false),
      },
      CHAT_TIMEOUT_MS,
      apiKey
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`Gemini API lỗi (${res.status}): ${errText.slice(0, 200)}`, apiKey),
      "PROVIDER_ERROR",
      res.status
    );
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!rawText.trim()) {
    throw new LLMError("Gemini không trả về nội dung JSON.", "EMPTY_RESPONSE");
  }

  try {
    return JSON.parse(stripMarkdownJsonFence(rawText)) as T;
  } catch {
    throw new LLMError("Gemini trả về JSON không hợp lệ.", "INVALID_JSON");
  }
}

async function openAICompatChatJSON<T>(
  provider: "openai" | "groq",
  system: string,
  user: string
): Promise<T> {
  const apiKey = getApiKey(provider);
  if (!apiKey) {
    throw new LLMError(`Chưa cấu hình API key cho ${provider}.`, "NOT_CONFIGURED");
  }
  const baseUrl = provider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1";
  const model = getModel();

  const res = await fetchWithTimeoutAndRetry(
    `${baseUrl}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    },
    CHAT_TIMEOUT_MS,
    apiKey
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`${provider} API lỗi (${res.status}): ${errText.slice(0, 200)}`, apiKey),
      "PROVIDER_ERROR",
      res.status
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const rawText = data.choices?.[0]?.message?.content ?? "";
  if (!rawText.trim()) {
    throw new LLMError(`${provider} không trả về nội dung JSON.`, "EMPTY_RESPONSE");
  }

  try {
    return JSON.parse(stripMarkdownJsonFence(rawText)) as T;
  } catch {
    throw new LLMError(`${provider} trả về JSON không hợp lệ.`, "INVALID_JSON");
  }
}

export async function chatJSON<T = unknown>(
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty
): Promise<T> {
  const provider = getProvider();
  if (provider === "gemini") {
    return geminiChatJSON<T>(system, user, responseSchema);
  }
  return openAICompatChatJSON<T>(provider, system, user);
}

async function geminiTranscribe(buffer: Buffer, mime: string): Promise<string> {
  const apiKey = getApiKey("gemini");
  if (!apiKey) {
    throw new LLMError("Chưa cấu hình GEMINI_API_KEY.", "NOT_CONFIGURED");
  }

  const baseMime = normalizeMime(mime);
  const geminiMime = SUPPORTED_GEMINI_AUDIO_MIMES[baseMime];
  if (!geminiMime) {
    throw new LLMError(
      `UNSUPPORTED_AUDIO: Định dạng âm thanh "${mime || "không rõ"}" không được Gemini hỗ trợ. Các định dạng hỗ trợ: mp3, wav, ogg, flac, aac.`,
      "UNSUPPORTED_AUDIO",
      400
    );
  }

  const model = getModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetchWithTimeoutAndRetry(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: "Chép lại chính xác nội dung cuộc gọi tiếng Việt, chỉ trả về văn bản thuần, không thêm lời bình",
              },
              {
                inline_data: {
                  mime_type: geminiMime,
                  data: buffer.toString("base64"),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
        },
      }),
    },
    AUDIO_TIMEOUT_MS,
    apiKey
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`Gemini STT lỗi (${res.status}): ${errText.slice(0, 200)}`, apiKey),
      "PROVIDER_ERROR",
      res.status
    );
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const transcript = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
  if (!transcript) {
    throw new LLMError("Không nhận diện được lời nói từ tệp âm thanh.", "EMPTY_RESPONSE");
  }
  return transcript;
}

async function openAICompatTranscribe(
  provider: "openai" | "groq",
  buffer: Buffer,
  mime: string
): Promise<string> {
  const apiKey = getApiKey(provider);
  if (!apiKey) {
    throw new LLMError(`Chưa cấu hình API key cho ${provider}.`, "NOT_CONFIGURED");
  }

  const baseMime = normalizeMime(mime) || "audio/mp3";
  const ext = MIME_TO_EXT[baseMime] || "mp3";
  const baseUrl = provider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1";
  const sttModel = provider === "groq" ? "whisper-large-v3" : "whisper-1";

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buffer)], { type: baseMime }), `audio.${ext}`);
  form.append("model", sttModel);
  form.append("language", "vi");

  const res = await fetchWithTimeoutAndRetry(
    `${baseUrl}/audio/transcriptions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    },
    AUDIO_TIMEOUT_MS,
    apiKey
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`${provider} STT lỗi (${res.status}): ${errText.slice(0, 200)}`, apiKey),
      "PROVIDER_ERROR",
      res.status
    );
  }

  const data = (await res.json()) as { text?: string };
  const transcript = (data.text ?? "").trim();
  if (!transcript) {
    throw new LLMError("Không nhận diện được lời nói từ tệp âm thanh.", "EMPTY_RESPONSE");
  }
  return transcript;
}

export async function transcribe(buffer: Buffer, mime: string): Promise<string> {
  const provider = getProvider();
  if (provider === "gemini") {
    return geminiTranscribe(buffer, mime);
  }
  return openAICompatTranscribe(provider, buffer, mime);
}
