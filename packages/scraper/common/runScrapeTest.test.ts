import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";

import type { Page } from "@playwright/test";

import { MaintenanceWindowError } from "./errors.ts";
import { collectPaginated, recordSkip } from "./paginate.ts";
import { runScrapeTest } from "./runScrapeTest.ts";
import type { TransformOutput } from "./types.ts";

function fakePage(closed: { count: number }): Page {
  return {
    content: async () => "<html>broken</html>",
    screenshot: async ({ path: p }: { path: string }) => {
      await fs.writeFile(p, "fake-png");
      return Buffer.from("");
    },
    close: async () => {
      closed.count += 1;
    },
  } as unknown as Page;
}

const validOutput = [
  {
    room_name: "ホールA",
    date: "2026-06-17",
    reservation: { RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_VACANT" },
  },
] as unknown as TransformOutput;

test("成功時に persist を呼び、既存の失敗レコードを clearFailure で除去する", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  await fs.mkdir(path.join(baseDir, "tokyo-test", "_failures"), { recursive: true });
  const staleJson = path.join(baseDir, "tokyo-test", "_failures", "施設A.json");
  await fs.writeFile(staleJson, "{}");

  const closed = { count: 0 };
  let persisted = false;
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設A",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage(closed),
    baseDir,
    prepare: async () => fakePage(closed),
    extract: async () => [1],
    transform: async () => validOutput,
    persist: async () => {
      persisted = true;
    },
  });

  assert.equal(persisted, true);
  await assert.rejects(() => fs.access(staleJson));
  assert.ok(closed.count >= 1);
});

test("prepare 失敗で step=prepare のレコードを書き、例外を再 throw する", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  const page = fakePage(closed);
  await assert.rejects(
    runScrapeTest({
      municipality: "tokyo-test",
      facility: "施設B",
      context: {},
      sourceRef: "tokyo-test/index.ts",
      page,
      baseDir,
      prepare: async () => {
        throw new Error("net::ERR_CONNECTION_RESET");
      },
      extract: async () => [1],
      transform: async () => validOutput,
      persist: async () => {},
    }),
    /net::ERR_CONNECTION_RESET/
  );
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_failures", "施設B.json"), "utf8")
  );
  assert.equal(json.failedStep, "prepare");
  assert.equal(json.classification, "transient");
  assert.equal(closed.count, 1);
});

test("メンテ窓の中なら prepare せず、_failures ではなく _skips に記録して MaintenanceWindowError を投げる", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  let prepared = false;
  await assert.rejects(
    runScrapeTest({
      municipality: "tokyo-test",
      facility: "施設M",
      context: {},
      sourceRef: "tokyo-test/index.ts",
      page: fakePage({ count: 0 }),
      baseDir,
      maintenanceWindowJst: [0, 7],
      now: new Date("2026-12-06T17:15:00Z"),
      prepare: async () => {
        prepared = true;
        return fakePage({ count: 0 });
      },
      extract: async () => [1],
      transform: async () => validOutput,
      persist: async () => {},
    }),
    MaintenanceWindowError
  );
  assert.equal(prepared, false);
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_skips", "施設M.json"), "utf8")
  );
  assert.equal(json.municipality, "tokyo-test");
  assert.equal(json.facility, "施設M");
  assert.match(json.reason, /0:00-7:00 JST/);
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_failures")));
});

test("曜日つきの窓は、その曜日ならスキップして理由に曜日を残し、別の曜日なら最後まで取る", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  let persisted = 0;
  const run = (facility: string, now: Date) =>
    runScrapeTest({
      municipality: "tokyo-test",
      facility,
      context: {},
      sourceRef: "tokyo-test/index.ts",
      page: fakePage({ count: 0 }),
      baseDir,
      maintenanceWindowJst: [0, 8, "thu"],
      now,
      prepare: async () => fakePage({ count: 0 }),
      extract: async () => [1],
      transform: async () => validOutput,
      persist: async () => {
        persisted++;
      },
    });

  await assert.rejects(run("木曜", new Date("2026-12-23T15:51:00Z")), MaintenanceWindowError);
  assert.equal(persisted, 0);
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_skips", "木曜.json"), "utf8")
  );
  assert.match(json.reason, /thu 0:00-8:00 JST/);
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_failures")));

  await run("水曜", new Date("2026-12-22T15:57:00Z"));
  assert.equal(persisted, 1);
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_skips", "水曜.json")));
});

test("サイトが休止ページを返して MaintenanceWindowError になったときも _skips に記録する", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  await assert.rejects(
    runScrapeTest({
      municipality: "tokyo-test",
      facility: "施設N",
      context: {},
      sourceRef: "tokyo-test/index.ts",
      page: fakePage({ count: 0 }),
      baseDir,
      prepare: async () => {
        throw new MaintenanceWindowError("システム休止: site under maintenance");
      },
      extract: async () => [1],
      transform: async () => validOutput,
      persist: async () => {},
    }),
    MaintenanceWindowError
  );
  await fs.access(path.join(baseDir, "tokyo-test", "_skips", "施設N.json"));
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_failures")));
});

test("extract が空配列なら step=extract・classification=unknown で捕捉する", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  const page = fakePage(closed);
  await assert.rejects(
    runScrapeTest({
      municipality: "tokyo-test",
      facility: "施設C",
      context: {},
      sourceRef: "tokyo-test/index.ts",
      page,
      baseDir,
      prepare: async () => fakePage(closed),
      extract: async () => [],
      transform: async () => validOutput,
      persist: async () => {},
    })
  );
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_failures", "施設C.json"), "utf8")
  );
  assert.equal(json.failedStep, "extract");
  assert.equal(json.classification, "unknown");
});

test("検証失敗で step=validate・classification=structural・validationErrors を記録する", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  const invalid = [
    {
      room_name: "",
      date: "2026-06-17",
      reservation: { RESERVATION_DIVISION_MORNING: "RESERVATION_STATUS_VACANT" },
    },
  ] as unknown as TransformOutput;
  const page = fakePage(closed);
  await assert.rejects(
    runScrapeTest({
      municipality: "tokyo-test",
      facility: "施設D",
      context: {},
      sourceRef: "tokyo-test/index.ts",
      page,
      baseDir,
      prepare: async () => fakePage(closed),
      extract: async () => [1],
      transform: async () => invalid,
      persist: async () => {},
    })
  );
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_failures", "施設D.json"), "utf8")
  );
  assert.equal(json.failedStep, "validate");
  assert.equal(json.classification, "structural");
  assert.ok(json.validationErrors.length > 0);
});

test("searchPage === page のとき二重 close しない", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  const page = fakePage(closed);
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設E",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page,
    baseDir,
    prepare: async () => page,
    extract: async () => [1],
    transform: async () => validOutput,
    persist: async () => {},
  });
  assert.equal(closed.count, 1);
});

test("成功してもページ送りを打ち切っていれば _truncations に記録を書く", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設C",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage(closed),
    baseDir,
    maxPages: 10,
    prepare: async () => fakePage(closed),
    extract: () =>
      collectPaginated<number>({
        label: "施設C",
        maxPages: 10,
        extractPage: async (i) => [i],
        goNext: async (i) => {
          if (i === 2) throw new Error("next button gone");
          return true;
        },
      }),
    transform: async () => validOutput,
    persist: async () => {},
  });

  const record = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_truncations", "施設C.json"), "utf8")
  );
  assert.equal(record.maxPages, 10);
  assert.deepEqual(record.truncations, [
    { label: "施設C", page: 3, phase: "goNext", message: "next button gone" },
  ]);
  await assert.rejects(() =>
    fs.access(path.join(baseDir, "tokyo-test", "_failures", "施設C.json"))
  );
});

function runTruncatedAt(
  t: TestContext,
  baseDir: string,
  { start, stop }: { start: string; stop: string }
) {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(start) });
  let persisted = 0;
  return runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設W",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage({ count: 0 }),
    baseDir,
    maxPages: 64,
    maintenanceWindowJst: [0, 7],
    prepare: async () => fakePage({ count: 0 }),
    extract: () =>
      collectPaginated<number>({
        label: "施設W",
        maxPages: 64,
        extractPage: async (i) => {
          if (i < 9) return [i];
          t.mock.timers.setTime(new Date(stop).getTime());
          throw new Error("Timeout 30000ms exceeded.\nCall log:");
        },
        goNext: async () => true,
      }),
    transform: async () => validOutput,
    persist: async () => {
      persisted++;
    },
  }).then(() => persisted);
}

test("ページ送りの途中でメンテ窓に入って打ち切ったら、取れた分を保存し、_truncations ではなく _skips に記録する", async (t) => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const persisted = await runTruncatedAt(t, baseDir, {
    start: "2026-12-26T23:59:45+09:00",
    stop: "2026-12-27T00:00:31+09:00",
  });

  assert.equal(persisted, 1);
  const json = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_skips", "施設W.json"), "utf8")
  );
  assert.match(json.reason, /0:00-7:00 JST.*10 \/ 64 extract: Timeout 30000ms exceeded\.\)$/);
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_truncations")));
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_failures")));
});

test("メンテ窓のあるサイトでも、窓の外で打ち切ったら _truncations に記録する", async (t) => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  await runTruncatedAt(t, baseDir, {
    start: "2026-12-26T23:58:45+09:00",
    stop: "2026-12-26T23:59:59+09:00",
  });

  await fs.access(path.join(baseDir, "tokyo-test", "_truncations", "施設W.json"));
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test", "_skips")));
});

test("メンテ窓に入っても、打ち切らずに取り終えたら何も記録しない", async (t) => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T23:59:45+09:00") });
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設X",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage({ count: 0 }),
    baseDir,
    maintenanceWindowJst: [0, 7],
    prepare: async () => fakePage({ count: 0 }),
    extract: async () => {
      t.mock.timers.setTime(new Date("2026-12-27T00:00:01+09:00").getTime());
      return [1];
    },
    transform: async () => validOutput,
    persist: async () => {},
  });
  await assert.rejects(() => fs.access(path.join(baseDir, "tokyo-test")));
});

test("ページの一部を飛ばしただけでも _truncations に記録を書く", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設H",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage(closed),
    baseDir,
    maxPages: 3,
    prepare: async () => fakePage(closed),
    extract: () =>
      collectPaginated<number>({
        label: "施設H",
        maxPages: 3,
        extractPage: async (i) => {
          if (i === 0) recordSkip("施設H", 1, "バッチ 1 を飛ばした");
          return [i];
        },
        goNext: async () => true,
      }),
    transform: async () => validOutput,
    persist: async () => {},
  });

  const record = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_truncations", "施設H.json"), "utf8")
  );
  assert.deepEqual(record.truncations, [
    { label: "施設H", page: 1, phase: "skip", message: "バッチ 1 を飛ばした" },
  ]);
});

test("打ち切りなく成功したら古い _truncations の記録を消す", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  await fs.mkdir(path.join(baseDir, "tokyo-test", "_truncations"), { recursive: true });
  const stale = path.join(baseDir, "tokyo-test", "_truncations", "施設D.json");
  await fs.writeFile(stale, "{}");

  const closed = { count: 0 };
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設D",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage(closed),
    baseDir,
    prepare: async () => fakePage(closed),
    extract: async () => [1],
    transform: async () => validOutput,
    persist: async () => {},
  });

  await assert.rejects(() => fs.access(stale));
});

test("expectedRooms の部屋が出力に無ければ保存したうえで _truncations に missingRooms を書く", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  let persisted = false;
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設I",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage(closed),
    baseDir,
    expectedRooms: ["ホールA", "練習室B"],
    prepare: async () => fakePage(closed),
    extract: async () => [1],
    transform: async () => validOutput,
    persist: async () => {
      persisted = true;
    },
  });

  assert.equal(persisted, true);
  const record = JSON.parse(
    await fs.readFile(path.join(baseDir, "tokyo-test", "_truncations", "施設I.json"), "utf8")
  );
  assert.deepEqual(record.missingRooms, ["練習室B"]);
  assert.deepEqual(record.truncations, []);
});

test("expectedRooms の部屋が出力に揃っていれば _truncations を書かない", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "runscrape-"));
  const closed = { count: 0 };
  await runScrapeTest({
    municipality: "tokyo-test",
    facility: "施設J",
    context: {},
    sourceRef: "tokyo-test/index.ts",
    page: fakePage(closed),
    baseDir,
    expectedRooms: ["ホールA"],
    prepare: async () => fakePage(closed),
    extract: async () => [1],
    transform: async () => validOutput,
    persist: async () => {},
  });

  await assert.rejects(() =>
    fs.access(path.join(baseDir, "tokyo-test", "_truncations", "施設J.json"))
  );
});
