import { execFile } from "node:child_process";
import { isIP } from "node:net";
import { devNull } from "node:os";

import { getReservationSystem } from "@shisetsu-viewer/shared";

import type { FailureRecord } from "./failureTypes.ts";
import { isViaJpProxy } from "./jpProxy.ts";
import { isWithinMaintenanceWindow } from "./maintenanceWindow.ts";
import { runAttempt } from "./runAttempt.ts";

const ENTRANCE_CHECK_TARGETS = new Set(["tokyo-koutou"]);

const CURL_FIELDS = [
  "http_code",
  "remote_ip",
  "time_namelookup",
  "time_connect",
  "time_appconnect",
  "time_starttransfer",
  "time_total",
] as const;

// 6 = 名前解決、7 = 接続、28 = 時間切れ
const UNREACHABLE_EXIT_CODES = new Set([6, 7, 28]);

export interface EntranceProbe {
  readonly reachable: boolean;
  readonly summary: string;
}

interface CurlResult {
  readonly exitCode: number | null;
  readonly stdout: string;
}

// -q と --noproxy は、curlrc や環境変数の proxy を通って出口 IP が proxy のものになるのを防ぐ。
// stderr や error.message は proxy の接続先を含みうるので、終了コードのほかは返さない。
function curl(args: readonly string[], timeoutMs: number): Promise<CurlResult> {
  const common = ["-q", "--silent", "--noproxy", "*", "--max-time", String(timeoutMs / 1000)];
  return new Promise((resolve) => {
    execFile("curl", [...common, ...args], (error, stdout) => {
      const code = error === null ? 0 : error.code;
      resolve({ exitCode: typeof code === "number" ? code : null, stdout });
    });
  });
}

export async function probeEntrance(url: string, timeoutMs: number): Promise<EntranceProbe> {
  const format = CURL_FIELDS.map((field) => `%{${field}}`).join("\t");
  const { exitCode, stdout } = await curl(
    ["--output", devNull, "--write-out", format, url],
    timeoutMs
  );
  const values = stdout.split("\t");
  const field = (name: (typeof CURL_FIELDS)[number]) =>
    values[CURL_FIELDS.indexOf(name)]?.trim() || "-";
  // 応答が遅いだけのサイトや、curl とブラウザの TLS の差で落とさないよう、TLS まで進めば到達とみなす
  const reachable =
    exitCode === null ||
    !UNREACHABLE_EXIT_CODES.has(exitCode) ||
    Number(field("time_appconnect")) > 0;
  return {
    reachable,
    summary: [
      `curl exit=${exitCode ?? "起動できず"}`,
      `HTTP=${field("http_code")}`,
      `接続先=${field("remote_ip")}`,
      `DNS=${field("time_namelookup")}s`,
      `connect=${field("time_connect")}s`,
      `TLS=${field("time_appconnect")}s`,
      `初回応答=${field("time_starttransfer")}s`,
      `合計=${field("time_total")}s`,
    ].join(" "),
  };
}

export async function fetchEgressIp(
  url = "https://checkip.amazonaws.com",
  timeoutMs = 5_000
): Promise<string> {
  const ip = (await curl([url], timeoutMs)).stdout.trim();
  return isIP(ip) === 0 ? "取得できず" : ip;
}

export interface EntranceCheckOptions {
  env?: NodeJS.ProcessEnv;
  now?: Date;
  log?: (line: string) => void;
  probe?: (url: string) => Promise<EntranceProbe>;
  egressIp?: () => Promise<string>;
  attempts?: number;
  intervalMs?: number;
}

/** 入口につながらなければ失敗レコードを、続けてよければ null を返す */
export async function checkEntrance(
  target: string,
  options: EntranceCheckOptions = {}
): Promise<FailureRecord | null> {
  if (!ENTRANCE_CHECK_TARGETS.has(target)) return null;
  const system = getReservationSystem(target);
  if (!system?.url) return null;
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const log = options.log ?? console.log;
  if (env["SCRAPER_PROXY"] || isViaJpProxy(target)) {
    log("入口の接続確認: proxy 経由");
    return null;
  }
  if (system.maintenanceWindowJst && isWithinMaintenanceWindow(system.maintenanceWindowJst, now)) {
    return null;
  }

  const probe = options.probe ?? ((url: string) => probeEntrance(url, 10_000));
  const attempts = options.attempts ?? 3;
  let last = "";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) {
      await new Promise((resolve) => setTimeout(resolve, options.intervalMs ?? 5_000));
    }
    const { reachable, summary } = await probe(system.url);
    log(`入口の接続確認 ${attempt}/${attempts}: ${summary}`);
    if (reachable) return null;
    last = summary;
  }
  log(`runner の出口 IP: ${await (options.egressIp ?? fetchEgressIp)()}`);

  return {
    municipality: target,
    facility: "(入口への接続)",
    context: {},
    failedStep: "prepare",
    classification: "transient",
    errorMessage: `入口に ${attempts} 回つながらない: ${last}`,
    errorStack: null,
    validationErrors: [],
    domSnapshotPath: null,
    screenshotPath: null,
    sourceRef: `${target}/index.ts`,
    ...runAttempt(env),
    capturedAt: now.toISOString(),
  };
}
