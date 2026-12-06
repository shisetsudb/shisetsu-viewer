import {
  DATE_RE,
  ID_RE,
  InstitutionSize,
  MUNICIPALITIES,
  RESERVATION_SYSTEMS,
} from "@shisetsu-viewer/shared";
import { z } from "zod";

export const MUNICIPALITY_HELP = Object.values(MUNICIPALITIES)
  .map((config) => `${config.key} (${config.label})`)
  .join(", ");

const RESERVATION_SYSTEM_HELP = Object.values(RESERVATION_SYSTEMS)
  .map((system) => `${system.key} (${system.label})`)
  .join(", ");

const INSTITUTION_SIZE_LABELS = {
  [InstitutionSize.LARGE]: "100人以上",
  [InstitutionSize.MEDIUM]: "50〜99人",
  [InstitutionSize.SMALL]: "50人未満",
};

export const INSTITUTION_SIZE_HELP = Object.entries(INSTITUTION_SIZE_LABELS)
  .map(([size, label]) => `${size} (${label})`)
  .join(", ");

// z.string().uuid() は使わない。施設 ID に RFC 4122 非準拠の UUID が含まれ、厳格検証で弾かれる。
export const institutionIdSchema = z.string().regex(ID_RE);

export const dateSchema = z.string().regex(DATE_RE);

export const municipalitySchema = z
  .array(z.string())
  .optional()
  .describe(`自治体キーでフィルタ。指定可能な値: ${MUNICIPALITY_HELP}`);

export const buildingIdSchema = z
  .string()
  .regex(ID_RE)
  .optional()
  .describe("建物 ID でフィルタ (list_institutions の building_id)");

export const reservationSystemSchema = z
  .array(z.string())
  .optional()
  .describe(`予約システムでフィルタ。指定可能な値: ${RESERVATION_SYSTEM_HELP}`);

export const institutionSizesSchema = z
  .array(z.string())
  .optional()
  .describe(`施設サイズでフィルタ。指定可能な値: ${INSTITUTION_SIZE_HELP}`);

// クライアントによっては真偽値を "true" の文字列で送ってくるので、文字列も受けて boolean に揃える
const flag = (description: string) =>
  z.union([z.boolean(), z.stringbool()]).optional().describe(description);

// API は true のフィルタだけを解釈するので、false は指定なしと同じになる。
export const instrumentFilterSchemas = {
  isAvailableStrings: flag("true で弦楽器が使える施設のみ"),
  isAvailableWoodwind: flag("true で木管楽器が使える施設のみ"),
  isAvailableBrass: flag("true で金管楽器が使える施設のみ"),
  isAvailablePercussion: flag("true で打楽器が使える施設のみ"),
};

export const onlyTrue = (value: boolean | undefined): true | undefined =>
  value === true ? true : undefined;

export const firstSchema = z
  .number()
  .int()
  .min(1)
  .max(100)
  .default(20)
  .describe("取得件数 (最大100、デフォルト20)");

export const afterSchema = z
  .string()
  .optional()
  .describe("ページネーション用カーソル (前回レスポンスの endCursor)");

// どのキーが残るかは fields 次第なので、値の型までは縛らない
export const rowSchema = z.record(z.string(), z.unknown());

export const pageInfoSchema = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});

export const fieldsSchema = <const T extends readonly [string, ...string[]]>(
  fields: T,
  label = "返却フィールドを指定しトークンを節約 (省略時は全フィールド)"
) =>
  z
    .array(z.enum(fields))
    .optional()
    .describe(`${label}。選択可能: ${fields.join(", ")}`);
