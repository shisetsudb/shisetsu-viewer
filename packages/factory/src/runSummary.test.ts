import assert from "node:assert/strict";
import { test } from "node:test";

import { buildRunSummary, parseFailureRecord, parseSkipRecord } from "./runSummary.ts";
import type { FailureRecordLite, JobInfo, SkipRecordLite } from "./types.ts";

const META = {
  runId: 100,
  runUrl: "https://example.test/runs/100",
  createdAt: "2026-10-03T08:23:00Z",
};

const job = (name: string, conclusion: string | null): JobInfo => ({ name, conclusion });
const rec = (
  municipality: string,
  facility: string,
  classification: FailureRecordLite["classification"],
  shard: string | null = null,
  phase: FailureRecordLite["phase"] = "retry"
): FailureRecordLite => ({ municipality, facility, classification, shard, phase });

const skip = (
  municipality: string,
  facility: string,
  shard: string,
  phase: SkipRecordLite["phase"] = "scrape"
): SkipRecordLite => ({ municipality, facility, phase, shard });

test("全シャード成功なら ok", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-kita (1/2)", "success"), job("Scrape tokyo-kita (2/2)", "success")],
    []
  );
  assert.deepEqual(s.municipalities, [
    { municipality: "tokyo-kita", status: "ok", failedFacilities: [] },
  ]);
});

test("成功したシャードにメンテ窓のスキップがあれば maintenance とし、スキップした施設を並べる", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-katsushika (1/2)", "success"),
      job("Scrape tokyo-katsushika (2/2)", "success"),
      job("Scrape tokyo-kita (1/1)", "success"),
    ],
    [],
    [
      skip("tokyo-katsushika", "高砂地区センター", "1/2"),
      skip("tokyo-katsushika", "青戸地区センター", "2/2"),
      skip("tokyo-katsushika", "高砂地区センター", "1/2"),
    ]
  );
  assert.deepEqual(s.municipalities, [
    {
      municipality: "tokyo-katsushika",
      status: "maintenance",
      failedFacilities: ["青戸地区センター", "高砂地区センター"],
    },
    { municipality: "tokyo-kita", status: "ok", failedFacilities: [] },
  ]);
});

test("失敗したシャードがあればメンテ窓のスキップより失敗の分類を優先する", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-ota (1/2)", "success"),
      job("Scrape tokyo-ota (2/2)", "failure"),
      job("Retry Scrape tokyo-ota (2/2)", "failure"),
    ],
    [rec("tokyo-ota", "大田区民ホール", "structural")],
    [skip("tokyo-ota", "池上文化センター", "1/2")]
  );
  assert.equal(s.municipalities[0]?.status, "structural");
});

test("retry で成功したシャードの scrape 時のスキップは数えず ok にする", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-ota (1/2)", "failure"),
      job("Retry Scrape tokyo-ota (1/2)", "success"),
      job("Scrape tokyo-ota (2/2)", "success"),
    ],
    [],
    [skip("tokyo-ota", "池上文化センター", "1/2")]
  );
  assert.deepEqual(s.municipalities[0], {
    municipality: "tokyo-ota",
    status: "ok",
    failedFacilities: [],
  });
});

test("retry で成功したシャードでも retry 時にスキップした施設は maintenance に数える", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-ota (1/2)", "failure"), job("Retry Scrape tokyo-ota (1/2)", "success")],
    [],
    [
      skip("tokyo-ota", "池上文化センター", "1/2"),
      skip("tokyo-ota", "大森文化センター", "1/2", "retry"),
    ]
  );
  assert.deepEqual(s.municipalities[0], {
    municipality: "tokyo-ota",
    status: "maintenance",
    failedFacilities: ["大森文化センター"],
  });
});

test("retry の無いシャードの scrape 時のスキップは maintenance に数える", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-ota (1/2)", "failure"),
      job("Retry Scrape tokyo-ota (1/2)", "success"),
      job("Scrape tokyo-ota (2/2)", "success"),
    ],
    [],
    [skip("tokyo-ota", "池上文化センター", "2/2")]
  );
  assert.equal(s.municipalities[0]?.status, "maintenance");
});

const KOUTOU_FAILED_TWICE = [
  job("Scrape tokyo-koutou (5/11)", "failure"),
  job("Retry Scrape tokyo-koutou (5/11)", "failure"),
];

test("初回と 1 回目が落ちても 2 回目のやり直しで成功したシャードは ok", () => {
  const s = buildRunSummary(
    META,
    [...KOUTOU_FAILED_TWICE, job("Second Retry Scrape tokyo-koutou (5/11)", "success")],
    [rec("tokyo-koutou", "(入口への接続)", "transient", "5/11")],
    [skip("tokyo-koutou", "森下文化センター", "5/11", "retry")]
  );
  assert.deepEqual(s.municipalities, [
    { municipality: "tokyo-koutou", status: "ok", failedFacilities: [] },
  ]);
});

test("2 回目のやり直しも落ちたら、そのシャードは 2 回目の記録だけで分類する", () => {
  const s = buildRunSummary(
    META,
    [...KOUTOU_FAILED_TWICE, job("Second Retry Scrape tokyo-koutou (5/11)", "failure")],
    [
      rec("tokyo-koutou", "森下文化センター", "structural", "5/11"),
      rec("tokyo-koutou", "(入口への接続)", "transient", "5/11", "retry2"),
    ]
  );
  assert.deepEqual(s.municipalities, [
    {
      municipality: "tokyo-koutou",
      status: "transient",
      failedFacilities: ["(入口への接続)"],
    },
  ]);
});

test("2 回目で成功したシャードの 1 回目の記録を、落ちたままの別シャードの分類に混ぜない", () => {
  const s = buildRunSummary(
    META,
    [
      ...KOUTOU_FAILED_TWICE,
      job("Second Retry Scrape tokyo-koutou (5/11)", "success"),
      job("Scrape tokyo-koutou (7/11)", "failure"),
      job("Retry Scrape tokyo-koutou (7/11)", "failure"),
      job("Second Retry Scrape tokyo-koutou (7/11)", "failure"),
    ],
    [
      rec("tokyo-koutou", "森下文化センター", "structural", "5/11"),
      rec("tokyo-koutou", "(入口への接続)", "transient", "7/11", "retry2"),
    ]
  );
  assert.equal(s.municipalities[0]?.status, "transient");
});

test("2 回目のやり直しが記録を残さず落ちたら、1 回目の記録があっても unknown", () => {
  const s = buildRunSummary(
    META,
    [...KOUTOU_FAILED_TWICE, job("Second Retry Scrape tokyo-koutou (5/11)", "cancelled")],
    [rec("tokyo-koutou", "(入口への接続)", "transient", "5/11")]
  );
  assert.equal(s.municipalities[0]?.status, "unknown");
});

test("2 回目のやり直しの conclusion がまだ null でも、1 回目の記録は使わない", () => {
  const s = buildRunSummary(
    META,
    [...KOUTOU_FAILED_TWICE, job("Second Retry Scrape tokyo-koutou (5/11)", null)],
    [
      rec("tokyo-koutou", "森下文化センター", "structural", "5/11"),
      rec("tokyo-koutou", "(入口への接続)", "transient", "5/11", "retry2"),
    ]
  );
  assert.deepEqual(s.municipalities[0], {
    municipality: "tokyo-koutou",
    status: "transient",
    failedFacilities: ["(入口への接続)"],
  });
});

test("2 回目が記録を残さず落ちたシャードは、別シャードに記録があっても unknown に数える", () => {
  const s = buildRunSummary(
    META,
    [
      ...KOUTOU_FAILED_TWICE,
      job("Second Retry Scrape tokyo-koutou (5/11)", "cancelled"),
      job("Scrape tokyo-koutou (7/11)", "failure"),
      job("Retry Scrape tokyo-koutou (7/11)", "failure"),
      job("Second Retry Scrape tokyo-koutou (7/11)", "failure"),
    ],
    [
      rec("tokyo-koutou", "森下文化センター", "structural", "5/11"),
      rec("tokyo-koutou", "(入口への接続)", "transient", "7/11", "retry2"),
    ]
  );
  assert.deepEqual(s.municipalities[0], {
    municipality: "tokyo-koutou",
    status: "unknown",
    failedFacilities: ["(入口への接続)", "(記録なし 5/11)"],
  });
});

test("2 回目のやり直しが無い自治体では、記録の無いシャードがあっても残りの記録で分類する", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-ota (1/2)", "failure"),
      job("Retry Scrape tokyo-ota (1/2)", "cancelled"),
      job("Scrape tokyo-ota (2/2)", "failure"),
      job("Retry Scrape tokyo-ota (2/2)", "failure"),
    ],
    [rec("tokyo-ota", "大田区民ホール", "transient", "2/2")]
  );
  assert.deepEqual(s.municipalities[0], {
    municipality: "tokyo-ota",
    status: "transient",
    failedFacilities: ["大田区民ホール"],
  });
});

test("2 回目のやり直しが始まらなければ 1 回目の記録で分類する", () => {
  const s = buildRunSummary(META, KOUTOU_FAILED_TWICE, [
    rec("tokyo-koutou", "(入口への接続)", "transient", "5/11"),
  ]);
  assert.equal(s.municipalities[0]?.status, "transient");
});

test("2 回目のやり直しで窓に当たった施設は maintenance に数える", () => {
  const s = buildRunSummary(
    META,
    [...KOUTOU_FAILED_TWICE, job("Second Retry Scrape tokyo-koutou (5/11)", "success")],
    [],
    [skip("tokyo-koutou", "森下文化センター", "5/11", "retry2")]
  );
  assert.equal(s.municipalities[0]?.status, "maintenance");
});

test("parseSkipRecord は記録からフェーズとシャードを読み、無ければ scrape と null にする", () => {
  assert.deepEqual(
    parseSkipRecord({
      municipality: "a",
      facility: "b",
      reason: "r",
      phase: "retry",
      shard: "2/3",
    }),
    { municipality: "a", facility: "b", phase: "retry", shard: "2/3" }
  );
  assert.deepEqual(parseSkipRecord({ municipality: "a", facility: "b" }), {
    municipality: "a",
    facility: "b",
    phase: "scrape",
    shard: null,
  });
  assert.equal(parseSkipRecord({ municipality: "a" }), null);
  assert.equal(parseSkipRecord(null), null);
});

test("シャードの分からないスキップは retry の成否にかかわらず maintenance に数える", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-ota (1/1)", "failure"), job("Retry Scrape tokyo-ota (1/1)", "success")],
    [],
    [{ municipality: "tokyo-ota", facility: "池上文化センター", phase: "scrape", shard: null }]
  );
  assert.equal(s.municipalities[0]?.status, "maintenance");
});

test("scrape で落ちても retry で成功したシャードは ok", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-ota (3/5)", "failure"), job("Retry Scrape tokyo-ota (3/5)", "success")],
    []
  );
  assert.equal(s.municipalities[0]?.status, "ok");
});

test("retry 後も落ちて structural レコードがあれば structural", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-kita (3/3)", "failure"), job("Retry Scrape tokyo-kita (3/3)", "failure")],
    [
      rec("tokyo-kita", "つつじホール", "structural"),
      rec("tokyo-kita", "つつじホール", "structural"),
    ]
  );
  assert.deepEqual(s.municipalities[0], {
    municipality: "tokyo-kita",
    status: "structural",
    failedFacilities: ["つつじホール"],
  });
});

test("失敗シャードにレコードが無ければ unknown", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-chuo (1/1)", "failure"), job("Retry Scrape tokyo-chuo (1/1)", "failure")],
    []
  );
  assert.equal(s.municipalities[0]?.status, "unknown");
});

test("retry ジョブが無い失敗シャードも失敗として数える", () => {
  const s = buildRunSummary(META, [job("Scrape tokyo-chuo (1/1)", "cancelled")], []);
  assert.equal(s.municipalities[0]?.status, "unknown");
});

test("infra は structural より優先する", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-sumida (1/1)", "failure"),
      job("Retry Scrape tokyo-sumida (1/1)", "failure"),
    ],
    [rec("tokyo-sumida", "(国内 proxy)", "infra"), rec("tokyo-sumida", "A", "structural")]
  );
  assert.equal(s.municipalities[0]?.status, "infra");
});

test("transient レコードだけなら transient", () => {
  const s = buildRunSummary(
    META,
    [job("Scrape tokyo-ota (1/1)", "failure"), job("Retry Scrape tokyo-ota (1/1)", "failure")],
    [rec("tokyo-ota", "A", "transient")]
  );
  assert.equal(s.municipalities[0]?.status, "transient");
});

test("他自治体のレコードは混ざらない", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-kita (1/1)", "failure"),
      job("Retry Scrape tokyo-kita (1/1)", "failure"),
      job("Scrape tokyo-ota (1/1)", "success"),
    ],
    [rec("tokyo-kita", "A", "structural"), rec("tokyo-ota", "B", "structural")]
  );
  assert.deepEqual(
    s.municipalities.map((m) => [m.municipality, m.status]),
    [
      ["tokyo-kita", "structural"],
      ["tokyo-ota", "ok"],
    ]
  );
});

test("前方一致する別スクレイパーを混同しない", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape tokyo-kita (1/1)", "success"),
      job("Scrape tokyo-kita-cocokita (1/1)", "failure"),
      job("Retry Scrape tokyo-kita-cocokita (1/1)", "failure"),
    ],
    [rec("tokyo-kita-cocokita", "ココキタ", "structural")]
  );
  assert.deepEqual(
    s.municipalities.map((m) => [m.municipality, m.status]),
    [
      ["tokyo-kita", "ok"],
      ["tokyo-kita-cocokita", "structural"],
    ]
  );
});

test("Scrape 以外のジョブ名は無視する", () => {
  const s = buildRunSummary(
    META,
    [job("prepare", "success"), job("Collect structural failures", null)],
    []
  );
  assert.deepEqual(s.municipalities, []);
});

test("parseFailureRecord は必須フィールドを検査する", () => {
  assert.deepEqual(
    parseFailureRecord({
      municipality: "tokyo-kita",
      facility: "A",
      classification: "infra",
      phase: "retry2",
      shard: "1/3",
      extra: 1,
    }),
    {
      municipality: "tokyo-kita",
      facility: "A",
      classification: "infra",
      phase: "retry2",
      shard: "1/3",
    }
  );
  assert.equal(parseFailureRecord({ municipality: "tokyo-kita", facility: "A" }), null);
  assert.equal(
    parseFailureRecord({ municipality: "tokyo-kita", facility: "A", classification: "weird" }),
    null
  );
  assert.equal(parseFailureRecord(null), null);
});

test("実例 run 38335269203: kawasaki の 1 シャードだけ retry 後も structural", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape kanagawa-kawasaki (3/4)", "success"),
      job("Scrape kanagawa-kawasaki (4/4)", "failure"),
      job("Scrape kanagawa-kawasaki (1/4)", "success"),
      job("Scrape kanagawa-kawasaki (2/4)", "success"),
      job("Scrape tokyo-sumida (1/1)", "success"),
      job("Retry Scrape kanagawa-kawasaki (4/4)", "failure"),
    ],
    [rec("kanagawa-kawasaki", "カルッツかわさき", "structural")]
  );
  assert.deepEqual(s.municipalities, [
    {
      municipality: "kanagawa-kawasaki",
      status: "structural",
      failedFacilities: ["カルッツかわさき"],
    },
    { municipality: "tokyo-sumida", status: "ok", failedFacilities: [] },
  ]);
});

test("実例 run 38821487431: kawasaki の全シャードが落ちても retry で救われた分は数えない", () => {
  const s = buildRunSummary(
    META,
    [
      job("Scrape kanagawa-kawasaki (3/4)", "failure"),
      job("Scrape kanagawa-kawasaki (4/4)", "failure"),
      job("Scrape kanagawa-kawasaki (2/4)", "failure"),
      job("Scrape kanagawa-kawasaki (1/4)", "failure"),
      job("Retry Scrape kanagawa-kawasaki (3/4)", "success"),
      job("Retry Scrape kanagawa-kawasaki (2/4)", "success"),
      job("Retry Scrape kanagawa-kawasaki (1/4)", "success"),
      job("Retry Scrape kanagawa-kawasaki (4/4)", "failure"),
    ],
    [rec("kanagawa-kawasaki", "カルッツかわさき", "structural")]
  );
  assert.deepEqual(s.municipalities[0]?.failedFacilities, ["カルッツかわさき"]);
  assert.equal(s.municipalities[0]?.status, "structural");
});

test("実例 run 37864920682: sumida の preflight HTTP 530", () => {
  const jobs = [
    job("Scrape kanagawa-kawasaki (1/4)", "success"),
    job("Scrape tokyo-sumida (1/1)", "failure"),
    job("Retry Scrape tokyo-sumida (1/1)", "failure"),
  ];
  assert.equal(buildRunSummary(META, jobs, []).municipalities[1]?.status, "unknown");
  assert.equal(
    buildRunSummary(META, jobs, [rec("tokyo-sumida", "(国内 proxy)", "infra")]).municipalities[1]
      ?.status,
    "infra"
  );
});
