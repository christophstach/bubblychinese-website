import type { D1PreparedStatement } from "@cloudflare/workers-types";
import type { ApiEnv } from "./index";

export type AttentionKind =
  | "failed-booking"
  | "failed-move"
  | "unclear-event"
  | "paid-cancellation"
  | "overlap"
  | "moved-in-google"
  | "deleted-in-google"
  | "declined"
  | "calendar-unreachable";

// Puts something on Ines's list. What is listed and still open stays as it is.
export const raise = (
  env: ApiEnv,
  kind: AttentionKind,
  lessonId: string | null,
  details: string,
): D1PreparedStatement =>
  env.DB.prepare(
    `INSERT INTO attention (id,kind,lesson_id,details,seen_at) VALUES (?,?,?,?,?)
     ON CONFLICT DO NOTHING`,
  ).bind(crypto.randomUUID(), kind, lessonId, details, env.now());

// Takes it off the list once it has settled itself.
export const settled = (
  env: ApiEnv,
  kind: AttentionKind,
  lessonId: string | null,
): D1PreparedStatement =>
  env.DB.prepare(
    `UPDATE attention SET resolved_at=?
     WHERE kind=? AND coalesce(lesson_id,'')=coalesce(?,'') AND resolved_at IS NULL`,
  ).bind(env.now(), kind, lessonId);
