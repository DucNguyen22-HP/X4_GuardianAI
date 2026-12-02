export type LLMProvider = "gemini" | "openai" | "groq" | "openrouter";

export interface JSONSchemaProperty {
  type: string;
  description?: string;
  enum?: string[];
  items?: JSONSchemaProperty;
  properties?: Record<string, JSONSchemaProperty>;
  required?: string[];
}

export interface ChatJSONOptions {
  retries?: number;
  timeoutMs?: number;
  noRateLimitWait?: boolean;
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
const RETRY_DELAY_MS = 1_500;
const RATE_LIMIT_DELAY_MS = 3_500;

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

// Theo tài liệu Groq STT (whisper-large-v3): flac, mp3, mp4, mpeg, mpga, m4a, ogg, wav, webm
export const SUPPORTED_GROQ_AUDIO_MIMES: Record<string, string> = {
  "audio/mp3": "mp3",
  "audio/mpeg": "mp3",
  "audio/mp4": "mp4",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/webm": "webm",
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
  "audio/mp4": "mp4",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
};

function parseProvider(raw?: string): LLMProvider | null {
  const norm = (raw || "").trim().toLowerCase();
  if (norm === "openai" || norm === "groq" || norm === "openrouter" || norm === "gemini") {
    return norm;
  }
  return null;
}

export interface LLMTarget {
  provider: LLMProvider;
  model: string;
}

export function getProvider(): LLMProvider {
  return parseProvider(process.env.LLM_PROVIDER) || "gemini";
}

export function getSTTProvider(): LLMProvider {
  return parseProvider(process.env.STT_PROVIDER) || getProvider();
}

function parseProviderTarget(raw: string): LLMTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const colonIdx = trimmed.indexOf(":");
  if (colonIdx === -1) {
    const provider = parseProvider(trimmed);
    return provider ? { provider, model: getModel(provider) } : null;
  }
  const provider = parseProvider(trimmed.slice(0, colonIdx));
  if (!provider) return null;
  const modelOverride = trimmed.slice(colonIdx + 1).trim();
  return { provider, model: modelOverride || getModel(provider) };
}

export function getLLMProviderTargets(): LLMTarget[] {
  const raw = (process.env.LLM_PROVIDER_CHAIN || "").trim();
  const defaultTarget = (): LLMTarget[] => {
    const p = getProvider();
    return [{ provider: p, model: getModel(p) }];
  };
  if (!raw) return defaultTarget();

  const seen = new Set<string>();
  const targets: LLMTarget[] = [];
  for (const part of raw.split(",")) {
    const t = parseProviderTarget(part);
    if (!t) continue;
    const key = `${t.provider}:${t.model}`;
    if (!seen.has(key)) {
      seen.add(key);
      targets.push(t);
    }
  }
  return targets.length > 0 ? targets : defaultTarget();
}

export function getLLMProviderChain(): string[] {
  return getLLMProviderTargets().map((t) => `${t.provider}:${t.model}`);
}

export function getSTTProviderChain(): LLMProvider[] {
  const raw = (process.env.STT_PROVIDER_CHAIN || "").trim();
  if (!raw) {
    const sttExplicit = parseProvider(process.env.STT_PROVIDER);
    if (sttExplicit && sttExplicit !== "openrouter") {
      return [sttExplicit];
    }
    return ["groq", "gemini"];
  }
  const parsed = raw
    .split(",")
    .map((s) => parseProvider(s))
    .filter((p): p is LLMProvider => p !== null && p !== "openrouter");
  const unique = Array.from(new Set(parsed));
  return unique.length > 0 ? unique : ["groq", "gemini"];
}

export function getModel(provider: LLMProvider = getProvider()): string {
  if (provider === "openai") return (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();
  if (provider === "groq") return (process.env.GROQ_MODEL || "openai/gpt-oss-120b").trim();
  if (provider === "openrouter") return (process.env.OPENROUTER_MODEL || "baidu/ernie-5.5-flash-preview:free").trim();
  return (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
}

export function getSTTModel(provider: LLMProvider = getSTTProvider()): string {
  if (provider === "groq") return (process.env.GROQ_STT_MODEL || "whisper-large-v3").trim();
  if (provider === "openai") return "whisper-1";
  if (provider === "gemini") return getModel("gemini");
  return getModel(provider);
}

export function getApiKey(provider: LLMProvider): string {
  if (provider === "openai") return (process.env.OPENAI_API_KEY || "").trim();
  if (provider === "groq") return (process.env.GROQ_API_KEY || "").trim();
  if (provider === "openrouter") return (process.env.OPENROUTER_API_KEY || "").trim();
  return (process.env.GEMINI_API_KEY || "").trim();
}

export function hasProviderKey(provider: LLMProvider): boolean {
  return getApiKey(provider).length > 0;
}

export function getConfiguredProviders(): Record<LLMProvider, boolean> {
  return {
    groq: hasProviderKey("groq"),
    gemini: hasProviderKey("gemini"),
    openrouter: hasProviderKey("openrouter"),
    openai: hasProviderKey("openai"),
  };
}

export function isConfigured(): boolean {
  return getLLMProviderTargets().some((t) => hasProviderKey(t.provider));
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
  apiKeyToRedact: string,
  options?: { retries?: number; noRateLimitWait?: boolean }
): Promise<Response> {
  let lastError: unknown;
  const maxRetries = Math.max(0, options?.retries ?? 1);
  const noRateLimitWait = Boolean(options?.noRateLimitWait);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);

      if (res.status === 429 && noRateLimitWait) {
        return res;
      }

      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        const retryAfterSec = Number(res.headers.get("retry-after") || "0");
        const delay = res.status === 429
          ? Math.min(Math.max(retryAfterSec * 1000, RATE_LIMIT_DELAY_MS), 10_000)
          : RETRY_DELAY_MS;
        await sleep(delay);
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < maxRetries) {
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

function extractJSON<T>(rawText: string): T {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(stripped) as T;
  } catch {
    const start = stripped.indexOf("{");
    if (start !== -1) {
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = start; i < stripped.length; i++) {
        const ch = stripped[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = !inString;
          continue;
        }
        if (!inString) {
          if (ch === "{") depth++;
          else if (ch === "}") {
            depth--;
            if (depth === 0) {
              const candidate = stripped.slice(start, i + 1);
              return JSON.parse(candidate) as T;
            }
          }
        }
      }
    }
    throw new LLMError("Phản hồi không chứa JSON hợp lệ.", "INVALID_JSON");
  }
}

async function geminiChatJSON<T>(
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty,
  options?: ChatJSONOptions,
  modelOverride?: string
): Promise<T> {
  const apiKey = getApiKey("gemini");
  if (!apiKey) {
    throw new LLMError("Chưa cấu hình GEMINI_API_KEY.", "NOT_CONFIGURED");
  }
  const model = modelOverride || getModel("gemini");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const timeoutMs = options?.timeoutMs ?? CHAT_TIMEOUT_MS;
  const fetchOpts = { retries: options?.retries, noRateLimitWait: options?.noRateLimitWait };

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
    timeoutMs,
    apiKey,
    fetchOpts
  );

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
      timeoutMs,
      apiKey,
      fetchOpts
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`Gemini API lỗi (${res.status}): ${errText.slice(0, 200)}`, apiKey),
      res.status === 429 ? "RATE_LIMIT" : "PROVIDER_ERROR",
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

  return extractJSON<T>(rawText);
}

async function openAICompatChatJSON<T>(
  provider: "openai" | "groq" | "openrouter",
  system: string,
  user: string,
  options?: ChatJSONOptions,
  modelOverride?: string
): Promise<T> {
  const apiKey = getApiKey(provider);
  if (!apiKey) {
    throw new LLMError(`Chưa cấu hình API key cho ${provider}.`, "NOT_CONFIGURED");
  }
  const timeoutMs = options?.timeoutMs ?? CHAT_TIMEOUT_MS;
  const fetchOpts = { retries: options?.retries, noRateLimitWait: options?.noRateLimitWait };

  const baseUrl =
    provider === "groq"
      ? "https://api.groq.com/openai/v1"
      : provider === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : "https://api.openai.com/v1";
  const model = modelOverride || getModel(provider);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = (process.env.OPENROUTER_SITE_URL || "http://localhost:3000").trim();
    headers["X-Title"] = "Guardian AI";
  }

  const callOnce = async (useResponseFormat: boolean, extraHint = ""): Promise<string> => {
    const bodyObj: Record<string, unknown> = {
      model,
      temperature: 0,
      messages: [
        { role: "system", content: extraHint ? `${system}\n\n${extraHint}` : system },
        { role: "user", content: user },
      ],
    };
    if (useResponseFormat) {
      bodyObj.response_format = { type: "json_object" };
    }

    let res = await fetchWithTimeoutAndRetry(
      `${baseUrl}/chat/completions`,
      { method: "POST", headers, body: JSON.stringify(bodyObj) },
      timeoutMs,
      apiKey,
      fetchOpts
    );

    if (res.status === 400 && useResponseFormat) {
      delete bodyObj.response_format;
      res = await fetchWithTimeoutAndRetry(
        `${baseUrl}/chat/completions`,
        { method: "POST", headers, body: JSON.stringify(bodyObj) },
        timeoutMs,
        apiKey,
        fetchOpts
      );
    }

    if (res.status === 429) {
      const errText = await res.text().catch(() => "");
      throw new LLMError(
        sanitizeMessage(`${provider} bị giới hạn tốc độ (429): ${errText.slice(0, 160)}`, apiKey),
        "RATE_LIMIT",
        429
      );
    }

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
    return rawText;
  };

  const raw1 = await callOnce(true);
  try {
    return extractJSON<T>(raw1);
  } catch (err) {
    if ((options?.retries ?? 1) <= 0) {
      throw err;
    }
    const raw2 = await callOnce(true, "CHỈ trả về đúng một đối tượng JSON hợp lệ, không kèm văn bản hay markdown.");
    return extractJSON<T>(raw2);
  }
}

async function callChatProvider<T>(
  provider: LLMProvider,
  model: string,
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty,
  options?: ChatJSONOptions
): Promise<T> {
  if (provider === "gemini") {
    return geminiChatJSON<T>(system, user, responseSchema, options, model);
  }
  return openAICompatChatJSON<T>(provider, system, user, options, model);
}

export async function chatJSONWithMeta<T = unknown>(
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty,
  options?: ChatJSONOptions
): Promise<{ data: T; provider: LLMProvider; model: string }> {
  const chain = getLLMProviderTargets().filter((t) => hasProviderKey(t.provider));
  if (chain.length === 0) {
    throw new LLMError("Chưa cấu hình API key cho bất kỳ LLM provider nào.", "NOT_CONFIGURED");
  }

  let lastError: unknown;
  for (let i = 0; i < chain.length; i++) {
    const { provider, model } = chain[i];
    const started = Date.now();
    try {
      const data = await callChatProvider<T>(provider, model, system, user, responseSchema, options);
      console.info("[llm.chat]", { provider, model, ms: Date.now() - started });
      return { data, provider, model };
    } catch (err) {
      lastError = err;
      const code = err instanceof LLMError ? err.code : "UNKNOWN";
      console.warn("[llm.chat] provider failed:", {
        provider,
        model,
        code,
        ms: Date.now() - started,
        hasNext: i < chain.length - 1,
      });
    }
  }

  throw lastError instanceof Error ? lastError : new LLMError("Tất cả LLM provider đều thất bại.", "PROVIDER_ERROR");
}

export async function chatJSON<T = unknown>(
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty,
  options?: ChatJSONOptions
): Promise<T> {
  const res = await chatJSONWithMeta<T>(system, user, responseSchema, options);
  return res.data;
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

  const model = getModel("gemini");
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
      res.status === 429 ? "RATE_LIMIT" : "PROVIDER_ERROR",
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
  if (provider === "groq" && !SUPPORTED_GROQ_AUDIO_MIMES[baseMime]) {
    throw new LLMError(
      `UNSUPPORTED_AUDIO: Định dạng âm thanh "${mime || "không rõ"}" không được Groq STT hỗ trợ. Hỗ trợ: flac, mp3, mp4, mpeg, m4a, ogg, wav, webm.`,
      "UNSUPPORTED_AUDIO",
      400
    );
  }

  const ext = (provider === "groq" ? SUPPORTED_GROQ_AUDIO_MIMES[baseMime] : MIME_TO_EXT[baseMime]) || "mp3";
  const baseUrl = provider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1";
  const sttModel = getSTTModel(provider);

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
      res.status === 429 ? "RATE_LIMIT" : "PROVIDER_ERROR",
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

export async function transcribeWithMeta(
  buffer: Buffer,
  mime: string
): Promise<{ transcript: string; provider: LLMProvider; model: string }> {
  const chain = getSTTProviderChain().filter((p) => hasProviderKey(p));
  if (chain.length === 0) {
    throw new LLMError("Chưa cấu hình API key cho bất kỳ STT provider nào.", "NOT_CONFIGURED");
  }

  let lastError: unknown;
  for (let i = 0; i < chain.length; i++) {
    const provider = chain[i];
    const model = getSTTModel(provider);
    const started = Date.now();
    try {
      const transcript =
        provider === "gemini"
          ? await geminiTranscribe(buffer, mime)
          : await openAICompatTranscribe(provider as "openai" | "groq", buffer, mime);
      console.info("[llm.transcribe]", { provider, model, ms: Date.now() - started });
      return { transcript, provider, model };
    } catch (err) {
      lastError = err;
      const code = err instanceof LLMError ? err.code : "UNKNOWN";
      console.warn("[llm.transcribe] provider failed:", {
        provider,
        model,
        code,
        ms: Date.now() - started,
        hasNext: i < chain.length - 1,
      });
    }
  }

  throw lastError instanceof Error ? lastError : new LLMError("Tất cả STT provider đều thất bại.", "PROVIDER_ERROR");
}

export async function transcribe(buffer: Buffer, mime: string): Promise<string> {
  const res = await transcribeWithMeta(buffer, mime);
  return res.transcript;
}
