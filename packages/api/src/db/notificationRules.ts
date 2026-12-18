import type { NotificationRule } from "@shisetsu-viewer/shared";

export async function getNotificationRules(
  db: D1Database,
  sub: string
): Promise<NotificationRule[]> {
  const row = await db
    .prepare(`SELECT rules FROM notification_rules WHERE sub = ?`)
    .bind(sub)
    .first<{ rules: string }>();
  if (!row) return [];
  const parsed: unknown = JSON.parse(row.rules);
  return Array.isArray(parsed) ? (parsed as NotificationRule[]) : [];
}

// 空の条件は行ごと消す。空配列の行を残すと、退会後に sub が D1 に残る。
export async function putNotificationRules(
  db: D1Database,
  sub: string,
  rules: NotificationRule[]
): Promise<void> {
  if (rules.length === 0) {
    await deleteNotificationRules(db, sub);
    return;
  }
  await db
    .prepare(
      `INSERT INTO notification_rules (sub, rules) VALUES (?1, ?2)
       ON CONFLICT (sub) DO UPDATE SET
         rules = excluded.rules,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE notification_rules.rules IS NOT excluded.rules`
    )
    .bind(sub, JSON.stringify(rules))
    .run();
}

export async function deleteNotificationRules(db: D1Database, sub: string): Promise<void> {
  await db.prepare(`DELETE FROM notification_rules WHERE sub = ?`).bind(sub).run();
}
