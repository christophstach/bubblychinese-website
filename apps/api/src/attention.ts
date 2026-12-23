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

// Closes the entry about an unclear event of this lesson, or of all lessons in the event whose Zoom
// link was just written. It stays open while another job of the lesson is unclear, or its link was
// refused and no later one was written.
export const settleUnclear = (
  env: ApiEnv,
  lessonId: string | null,
  zoomEventId: string | null,
): D1PreparedStatement =>
  env.DB.prepare(
    `UPDATE attention SET resolved_at=?1
     WHERE kind='unclear-event' AND resolved_at IS NULL
       AND (lesson_id IS ?2 OR lesson_id IN (SELECT id FROM lessons WHERE event_id=?3))
       AND NOT EXISTS (SELECT 1 FROM calendar_jobs j WHERE j.lesson_id IS attention.lesson_id
         AND (j.state='unclear' OR (j.kind='zoom' AND j.state='failed' AND NOT EXISTS (
           SELECT 1 FROM calendar_jobs later JOIN lessons a ON a.id=later.lesson_id
             JOIN lessons b ON b.id=j.lesson_id AND b.event_id=a.event_id
           WHERE later.kind='zoom' AND later.state='done' AND later.rowid>j.rowid))))`,
  ).bind(env.now(), lessonId, zoomEventId);
