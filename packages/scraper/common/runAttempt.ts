// factory がやり直しで取り直したシャードの記録を捨てるのに使う。artifact 名は展開時に残らないことがある
export function runAttempt(env: NodeJS.ProcessEnv = process.env): {
  phase: string | null;
  shard: string | null;
} {
  return { phase: env["SCRAPER_PHASE"] || null, shard: env["SCRAPER_SHARD"] || null };
}
