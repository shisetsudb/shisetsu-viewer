import { useState } from "react";

// モジュール読み込み時に確定させると、長寿命タブで日付がずれる。
export const useToday = (): Date => useState(() => new Date())[0];
