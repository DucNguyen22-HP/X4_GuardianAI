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
  if (raw === "openai" || raw === "groq" || raw === "openrouter" || raw === "gemini") return raw;
  return "gemini";
}

export function getModel(): string {
  const provider = getProvider();
  if (provider === "openai") return (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();
  if (provider === "groq") return (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim();
  if (provider === "openrouter") return (process.env.OPENROUTER_MODEL || "baidu/ernie-5.5-flash-preview:free").trim();
  return (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
}

function getApiKey(provider: LLMProvider): string {
  if (provider === "openai") return (process.env.OPENAI_API_KEY || "").trim();
  if (provider === "groq") return (process.env.GROQ_API_KEY || "").trim();
  if (provider === "openrouter") return (process.env.OPENROUTER_API_KEY || "").trim();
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
    // Tìm đối tượng JSON {...} đầu tiên trong phản hồi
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
  options?: ChatJSONOptions
): Promise<T> {
  const apiKey = getApiKey("gemini");
  if (!apiKey) {
    throw new LLMError("Chưa cấu hình GEMINI_API_KEY.", "NOT_CONFIGURED");
  }
  const model = getModel();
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
  options?: ChatJSONOptions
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
  const model = getModel();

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

    // Nếu model không hỗ trợ response_format json_object, thử bỏ tham số đó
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
    // Retry 1 lần nếu parse JSON lỗi
    const raw2 = await callOnce(true, "CHỈ trả về đúng một đối tượng JSON hợp lệ, không kèm văn bản hay markdown.");
    return extractJSON<T>(raw2);
  }
}

export async function chatJSON<T = unknown>(
  system: string,
  user: string,
  responseSchema?: JSONSchemaProperty,
  options?: ChatJSONOptions
): Promise<T> {
  const provider = getProvider();
  if (provider === "gemini") {
    return geminiChatJSON<T>(system, user, responseSchema, options);
  }
  return openAICompatChatJSON<T>(provider, system, user, options);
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

async function openRouterTranscribe(buffer: Buffer, mime: string): Promise<string> {
  const apiKey = getApiKey("openrouter");
  if (!apiKey) {
    throw new LLMError("Chưa cấu hình OPENROUTER_API_KEY.", "NOT_CONFIGURED");
  }

  const baseMime = normalizeMime(mime);
  if (!SUPPORTED_GEMINI_AUDIO_MIMES[baseMime]) {
    throw new LLMError(
      `UNSUPPORTED_AUDIO: Định dạng âm thanh "${mime || "không rõ"}" không được hỗ trợ qua OpenRouter. Hỗ trợ: mp3, wav, ogg, flac, aac.`,
      "UNSUPPORTED_AUDIO",
      400
    );
  }

  const format = MIME_TO_EXT[baseMime] || "mp3";
  const configuredModel = getModel();
  const sttModel =
    (process.env.OPENROUTER_STT_MODEL || "").trim() ||
    (configuredModel.startsWith("google/gemini-") || configuredModel.includes("omni") || configuredModel.includes("audio")
      ? configuredModel
      : "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");

  const res = await fetchWithTimeoutAndRetry(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": (process.env.OPENROUTER_SITE_URL || "http://localhost:3000").trim(),
        "X-Title": "Guardian AI",
      },
      body: JSON.stringify({
        model: sttModel,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Chép lại chính xác nội dung cuộc gọi tiếng Việt, chỉ trả về văn bản thuần, không thêm lời bình.",
              },
              {
                type: "input_audio",
                input_audio: {
                  data: buffer.toString("base64"),
                  format,
                },
              },
            ],
          },
        ],
      }),
    },
    AUDIO_TIMEOUT_MS,
    apiKey
  );

  if (res.status === 400 || res.status === 404 || res.status === 422) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`UNSUPPORTED_AUDIO: OpenRouter (${sttModel}) không hỗ trợ âm thanh (${res.status}): ${errText.slice(0, 160)}`, apiKey),
      "UNSUPPORTED_AUDIO",
      400
    );
  }

  if (res.status === 429) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`OpenRouter STT bị giới hạn tốc độ (429): ${errText.slice(0, 160)}`, apiKey),
      "RATE_LIMIT",
      429
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new LLMError(
      sanitizeMessage(`OpenRouter STT lỗi (${res.status}): ${errText.slice(0, 200)}`, apiKey),
      "PROVIDER_ERROR",
      res.status
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const transcript = (data.choices?.[0]?.message?.content ?? "").trim();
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

export async function transcribe(buffer: Buffer, mime: string): Promise<string> {
  const provider = getProvider();
  if (provider === "gemini") {
    return geminiTranscribe(buffer, mime);
  }
  if (provider === "openrouter") {
    return openRouterTranscribe(buffer, mime);
  }
  return openAICompatTranscribe(provider, buffer, mime);
}
