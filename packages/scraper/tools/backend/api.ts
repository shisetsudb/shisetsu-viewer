import type {
  Building,
  BuildingDto,
  Institution,
  InstitutionDetail,
  Page,
} from "@shisetsu-viewer/shared";

import type { InstitutionKeyMap, ReservationRow } from "./types.ts";

const CHUNK = 500;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

class RetryableError extends Error {}

// 送信先はどれも冪等（GET と upsert の PUT）なので、ECONNRESET などの通信断も 5xx と同じく再送してよい。
async function fetchOrRetryable(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    throw new RetryableError(`fetch failed: ${url}`, { cause: error });
  }
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= MAX_RETRIES || !(error instanceof RetryableError)) throw error;
      await new Promise((resolve) => setTimeout(resolve, BASE_DELAY_MS * Math.pow(2, attempt)));
    }
  }
}

// OIDC の環境変数は job に `permissions: id-token: write` があるときだけ注入される。
async function getAuthHeaders(): Promise<Record<string, string>> {
  const requestUrl = process.env["ACTIONS_ID_TOKEN_REQUEST_URL"];
  const requestToken = process.env["ACTIONS_ID_TOKEN_REQUEST_TOKEN"];
  if (requestUrl && requestToken) {
    const audience = process.env["OIDC_AUDIENCE"] ?? "https://api.shisetsudb.com";
    const value = await withRetry(async () => {
      const res = await fetchOrRetryable(`${requestUrl}&audience=${encodeURIComponent(audience)}`, {
        headers: { Authorization: `bearer ${requestToken}` },
      });
      if (res.status >= 500) throw new RetryableError(`OIDC token fetch failed: ${res.status}`);
      if (!res.ok) throw new Error(`OIDC token fetch failed: ${res.status}`);
      return ((await res.json()) as { value: string }).value;
    });
    return { Authorization: `Bearer ${value}` };
  }
  return { "X-Admin-Key": requireEnv("ADMIN_API_KEY") };
}

interface UpsertResponse {
  received: number;
  rowsWritten: number;
  deferred: boolean;
}

async function putJson<T>(path: string, body: unknown): Promise<T> {
  const endpoint = requireEnv("API_ENDPOINT");
  const headers = { "Content-Type": "application/json", ...(await getAuthHeaders()) };
  return withRetry(async () => {
    const res = await fetchOrRetryable(`${endpoint}${path}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(body),
    });
    if (res.status >= 500) throw new RetryableError(`HTTP error! status: ${res.status}`);
    if (!res.ok && res.status !== 202) {
      throw new Error(`API error ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as T;
  });
}

export async function upsertReservations(
  rows: ReservationRow[],
  reservationSystem: string,
  municipality: string,
  runId: string
): Promise<number> {
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const res = await putJson<UpsertResponse>("/v1/admin/reservations", {
      reservationSystem,
      municipality,
      runId,
      rows: chunk,
    });
    written += res.rowsWritten;
    if (res.deferred) {
      console.warn(`d1: daily write budget reached; remaining chunks deferred to next run`);
      break;
    }
    console.log(`d1: ${i + 1} ~ ${i + chunk.length}, rows_written: ${res.rowsWritten}`);
  }
  return written;
}

export async function upsertBuildings(rows: Building[]): Promise<number> {
  const res = await putJson<UpsertResponse>("/v1/admin/buildings", { rows });
  return res.rowsWritten;
}

export async function upsertInstitutions(rows: Institution[]): Promise<number> {
  const res = await putJson<UpsertResponse>("/v1/admin/institutions", { rows });
  return res.rowsWritten;
}

async function getAllPages<T>(path: string, params: Record<string, string>): Promise<T[]> {
  const endpoint = requireEnv("API_ENDPOINT");
  const all: T[] = [];
  let cursor: string | null = null;
  do {
    const qs = new URLSearchParams({ ...params, limit: "100" });
    if (cursor) qs.set("cursor", cursor);
    const url = `${endpoint}${path}?${qs.toString()}`;
    const page = await withRetry(async () => {
      const res = await fetchOrRetryable(url);
      if (res.status >= 500) throw new RetryableError(`D1 ${path} error ${res.status}`);
      if (!res.ok) throw new Error(`D1 ${path} error ${res.status}: ${await res.text()}`);
      return (await res.json()) as Page<T>;
    });
    all.push(...page.items);
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (cursor);
  return all;
}

// detail=true はエッジキャッシュに載らない。施設 upsert 直後にキーマップを引くのでキャッシュされる経路は使わない。
export async function fetchInstitutionKeyMap(
  municipality: string,
  reservationSystem: string
): Promise<InstitutionKeyMap> {
  const map: InstitutionKeyMap = {};
  const rows = await getAllPages<InstitutionDetail>("/v1/institutions", {
    municipality,
    reservationSystem,
    detail: "true",
  });
  for (const i of rows) {
    map[`${i.building_system_name}-${i.institution_system_name}`] = i.id;
  }
  return map;
}

export async function exportInstitutions(
  municipality: string
): Promise<{ buildings: Building[]; institutions: Institution[] }> {
  const buildings = await getAllPages<BuildingDto>("/v1/buildings", { municipality });
  const details = await getAllPages<InstitutionDetail>("/v1/institutions", {
    municipality,
    detail: "true",
  });
  return {
    buildings: buildings.map(({ updated_at: _updatedAt, ...building }) => building),
    institutions: details.map(
      ({
        updated_at: _updatedAt,
        reservation_system: _reservationSystem,
        prefecture: _prefecture,
        municipality: _municipality,
        building: _building,
        building_kana: _buildingKana,
        building_system_name: _buildingSystemName,
        address: _address,
        hall,
        ...room
      }): Institution => (hall ? { ...room, hall } : room)
    ),
  };
}
