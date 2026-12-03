import { sb } from "@/lib/store";
import type { SimilarScenarioMatch, Transaction } from "@/lib/types";

// Ngưỡng cosine similarity trên vector thưa n-gram từ (hiệu chỉnh qua scripts/eval-match.mjs: max âm=0.3951, chọn 0.42 để có biên an toàn, khớp 6/8 biến thể, 0/46 nhầm)
export const SCENARIO_MATCH_THRESHOLD = 0.42;
export const SCENARIO_MATCH_MIN_BASE_RISK = 30;
export const SCENARIO_MATCH_STRONG = 0.60;

const HASH_DIM = 4096;
const MAX_COMMUNITY_SCENARIOS = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CommunityScenarioRecord {
  id?: string;
  transcript: string;
  scam_type?: string | null;
  created_at: string;
}

export type SparseVector = Map<number, number>;

export function isScenarioMatchEnabled(): boolean {
  return process.env.SCENARIO_MATCH?.trim().toLowerCase() !== "off";
}

export function normalizeTranscript(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeWords(text: string): string[] {
  const norm = normalizeTranscript(text);
  return norm ? norm.split(" ") : [];
}

function fnv1a32(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Xây dựng vector thưa (hashing trick) từ unigram + bigram từ với trọng số sublinear (1 + log tf), chuẩn hóa L2.
 */
export function buildSparseNgramVector(text: string, dims: number = HASH_DIM): SparseVector {
  const words = tokenizeWords(text);
  const tfMap = new Map<string, number>();

  for (let i = 0; i < words.length; i++) {
    const uni = `1:${words[i]}`;
    tfMap.set(uni, (tfMap.get(uni) ?? 0) + 1);

    if (i + 1 < words.length) {
      const bi = `2:${words[i]}_${words[i + 1]}`;
      tfMap.set(bi, (tfMap.get(bi) ?? 0) + 1);
    }
  }

  const vec: SparseVector = new Map();
  for (const [term, tf] of tfMap.entries()) {
    const weight = 1 + Math.log(tf);
    const idx = fnv1a32(term) % dims;
    vec.set(idx, (vec.get(idx) ?? 0) + weight);
  }

  let normSq = 0;
  for (const v of vec.values()) {
    normSq += v * v;
  }
  if (normSq > 0) {
    const invNorm = 1 / Math.sqrt(normSq);
    for (const [k, v] of vec.entries()) {
      vec.set(k, v * invNorm);
    }
  }

  return vec;
}

export function cosineSimilarity(vecA: SparseVector, vecB: SparseVector): number {
  if (vecA.size === 0 || vecB.size === 0) return 0;
  const [smaller, larger] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];
  let dot = 0;
  for (const [idx, val] of smaller.entries()) {
    const other = larger.get(idx);
    if (other !== undefined) {
      dot += val * other;
    }
  }
  return Math.max(0, Math.min(1, dot));
}

export function matchAgainstScenarios(
  transcript: string,
  corpus: CommunityScenarioRecord[],
  threshold: number = SCENARIO_MATCH_THRESHOLD
): SimilarScenarioMatch | null {
  const queryVec = buildSparseNgramVector(transcript);
  if (queryVec.size === 0 || corpus.length === 0) return null;

  let matches = 0;
  let bestSim = -1;
  let bestRecord: CommunityScenarioRecord | null = null;

  for (const item of corpus) {
    if (!item.transcript || !item.transcript.trim()) continue;
    const itemVec = buildSparseNgramVector(item.transcript);
    const sim = cosineSimilarity(queryVec, itemVec);
    if (sim >= threshold) {
      matches += 1;
      if (
        sim > bestSim ||
        (sim === bestSim && bestRecord && item.created_at > bestRecord.created_at)
      ) {
        bestSim = sim;
        bestRecord = item;
      }
    }
  }

  if (!bestRecord || matches === 0) return null;

  return {
    similarity: Math.round(bestSim * 100) / 100,
    scam_type: bestRecord.scam_type?.trim() || "Khác",
    matched_at: bestRecord.created_at,
    matches,
  };
}

export async function findSimilarCommunityScenario(
  transcript: string,
  excludeTransactionId?: string
): Promise<SimilarScenarioMatch | null> {
  if (!isScenarioMatchEnabled()) return null;
  if (!transcript || !transcript.trim()) return null;

  const cleanExclude = excludeTransactionId?.trim() || "";

  if (sb) {
    let query = sb
      .from("transactions")
      .select("id, transcript, scam_type, created_at")
      .eq("status", "blocked")
      .eq("guardian_decision", "block")
      .not("transcript", "is", null)
      .order("created_at", { ascending: false })
      .limit(MAX_COMMUNITY_SCENARIOS);

    if (cleanExclude && UUID_RE.test(cleanExclude)) {
      query = query.neq("id", cleanExclude);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Supabase scenario query error: ${error.message}`);
    }

    const corpus: CommunityScenarioRecord[] = (data ?? [])
      .filter((r): r is { id: string; transcript: string; scam_type: string | null; created_at: string } =>
        typeof r.transcript === "string" && r.transcript.trim().length > 0
      );

    return matchAgainstScenarios(transcript, corpus);
  }

  // Fallback bộ nhớ tạm
  const g = globalThis as typeof globalThis & { __txMem?: Map<string, Transaction> };
  const corpus: CommunityScenarioRecord[] = [];
  for (const tx of g.__txMem?.values() ?? []) {
    if (
      tx.status === "blocked" &&
      tx.guardian_decision === "block" &&
      tx.transcript &&
      tx.transcript.trim() &&
      tx.id !== cleanExclude
    ) {
      corpus.push({
        id: tx.id,
        transcript: tx.transcript,
        scam_type: tx.scam_type ?? null,
        created_at: tx.created_at,
      });
    }
  }

  corpus.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return matchAgainstScenarios(transcript, corpus.slice(0, MAX_COMMUNITY_SCENARIOS));
}
