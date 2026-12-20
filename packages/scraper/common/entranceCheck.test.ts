import assert from "node:assert/strict";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { test } from "node:test";

import { checkEntrance, fetchEgressIp, probeEntrance } from "./entranceCheck.ts";

const UNREACHABLE = { reachable: false, summary: "curl exit=28 HTTP=000" };
const REACHABLE = { reachable: true, summary: "curl exit=0 HTTP=200" };

async function listen(server: net.Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

function recorder() {
  const lines: string[] = [];
  return { lines, log: (line: string) => void lines.push(line) };
}

test("3 回つながらなければ出口 IP と各回の時間をログに残し、transient の記録を返す", async () => {
  const { lines, log } = recorder();
  const urls: string[] = [];
  const record = await checkEntrance("tokyo-koutou", {
    env: { SCRAPER_PHASE: "retry", SCRAPER_SHARD: "5/11" },
    now: new Date("2026-12-20T00:00:00Z"),
    log,
    probe: async (url) => {
      urls.push(url);
      return UNREACHABLE;
    },
    egressIp: async () => "192.0.2.10",
    intervalMs: 0,
  });
  assert.equal(urls.length, 3);
  assert.equal(urls[0], "https://www.kcf.or.jp/yoyaku/shisetsu/");
  assert.equal(lines.length, 4);
  assert.match(lines[2] ?? "", /3\/3: curl exit=28/);
  assert.match(lines[3] ?? "", /出口 IP: 192\.0\.2\.10/);
  assert.equal(record?.classification, "transient");
  assert.equal(record?.municipality, "tokyo-koutou");
  assert.equal(record?.phase, "retry");
  assert.equal(record?.shard, "5/11");
});

test("途中でつながれば記録を返さず、出口 IP も調べない", async () => {
  const results = [UNREACHABLE, REACHABLE];
  const { lines, log } = recorder();
  const record = await checkEntrance("tokyo-koutou", {
    env: {},
    log,
    probe: async () => results.shift() ?? assert.fail("つながったあとも確認している"),
    egressIp: async () => assert.fail("成功時に出口 IP を調べている"),
    intervalMs: 0,
  });
  assert.equal(record, null);
  assert.equal(lines.length, 2);
});

test("確認の対象外の自治体には何もしない", async () => {
  for (const target of ["tokyo-kita", "tokyo-adachi", "tokyo-sumida"]) {
    const { lines, log } = recorder();
    const record = await checkEntrance(target, {
      env: {},
      log,
      probe: async () => assert.fail("対象外の自治体に接続している"),
    });
    assert.equal(record, null);
    assert.deepEqual(lines, []);
  }
});

test("proxy を通る実行では「proxy 経由」とだけ書き、接続も出口 IP の取得もしない", async () => {
  const { lines, log } = recorder();
  const record = await checkEntrance("tokyo-koutou", {
    env: { SCRAPER_PROXY: "http://user:secret@proxy.example.test:8888" },
    log,
    probe: async () => assert.fail("proxy 経由の実行で接続を確認している"),
    egressIp: async () => assert.fail("proxy 経由の実行で出口 IP を調べている"),
  });
  assert.equal(record, null);
  assert.deepEqual(lines, ["入口の接続確認: proxy 経由"]);
});

test("環境変数に proxy があっても使わず、ログにも記録にも接続先や認証情報を出さない", async (t) => {
  let proxied = 0;
  const proxy = http.createServer((_, res) => {
    proxied++;
    res.end("203.0.113.9");
  });
  const proxyPort = await listen(proxy);
  t.after(() => proxy.close());
  const names = ["http_proxy", "https_proxy", "HTTPS_PROXY", "ALL_PROXY"] as const;
  const saved = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = `http://user:secret@127.0.0.1:${proxyPort}`;
  t.after(() => {
    names.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  });

  const origin = http.createServer((_, res) => res.end("198.51.100.7\n"));
  const originPort = await listen(origin);
  t.after(() => origin.close());
  const { lines, log } = recorder();
  const record = await checkEntrance("tokyo-koutou", {
    env: process.env,
    log,
    probe: () => probeEntrance("http://127.0.0.1:1/", 2_000),
    egressIp: () => fetchEgressIp(`http://127.0.0.1:${originPort}/`, 2_000),
    intervalMs: 0,
  });

  assert.equal(proxied, 0);
  const output = [...lines, JSON.stringify(record)].join("\n");
  assert.match(output, /198\.51\.100\.7/);
  assert.doesNotMatch(output, new RegExp(`secret|user:|203\\.0\\.113\\.9|${proxyPort}`));
});

test("応答があれば HTTP エラーでも到達とみなし、段階別の時間を返す", async (t) => {
  const server = http.createServer((_, res) => res.writeHead(503).end());
  const port = await listen(server);
  t.after(() => server.close());
  const { reachable, summary } = await probeEntrance(`http://127.0.0.1:${port}/`, 2_000);
  assert.equal(reachable, true);
  assert.match(
    summary,
    /^curl exit=0 HTTP=503 接続先=127\.0\.0\.1 DNS=[\d.]+s connect=[\d.]+s TLS=[\d.]+s 初回応答=[\d.]+s 合計=[\d.]+s$/
  );
});

test("接続を拒否されたら到達しなかったとみなす", async () => {
  const { reachable, summary } = await probeEntrance("http://127.0.0.1:1/", 2_000);
  assert.equal(reachable, false);
  assert.match(summary, /^curl exit=7 HTTP=000/);
});

test("名前を解決できなければ到達しなかったとみなす", async () => {
  const { reachable, summary } = await probeEntrance("https://entrance.invalid/", 5_000);
  assert.equal(reachable, false);
  assert.match(summary, /^curl exit=(6|28) HTTP=000/);
});

test("TLS の応答が返らないまま時間切れになったら到達しなかったとみなす", async (t) => {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => void sockets.add(socket));
  const port = await listen(server);
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  const { reachable, summary } = await probeEntrance(`https://127.0.0.1:${port}/`, 300);
  assert.equal(reachable, false);
  assert.match(summary, /^curl exit=28 HTTP=000/);
});

test("TLS のやりとりで curl だけが失敗しても到達とみなす", async (t) => {
  const server = net.createServer((socket) => {
    socket.on("error", () => {});
    socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
  });
  const port = await listen(server);
  t.after(() => server.close());
  const { reachable, summary } = await probeEntrance(`https://127.0.0.1:${port}/`, 2_000);
  assert.equal(reachable, true);
  assert.match(summary, /^curl exit=35 /);
});

test("出口 IP の応答が IP でなければ中身を出さない", async (t) => {
  const server = http.createServer((_, res) => res.end("<html>blocked</html>"));
  const port = await listen(server);
  t.after(() => server.close());
  assert.equal(await fetchEgressIp(`http://127.0.0.1:${port}/`, 2_000), "取得できず");
});
