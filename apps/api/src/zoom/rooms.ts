import { eq, or, sql } from "drizzle-orm";
import { Schema } from "effect";
import { openDb, type Db } from "../db";
import type { ApiEnv } from "../index";
import { reportNow, tagOf } from "../report";
import { readRules } from "../rules";
import { lessons, zoomRooms } from "../schema/lessons";
import { hasPasscode, ZoomError, type Room, type Zoom } from "./client";
import type { LinkedZoom } from "./connection";

const decodeUrl = Schema.decodeUnknownSync(Schema.NullOr(Schema.String));

// What a room belongs to. All dates of a weekly series share one.
export const bookingOf = ({ id, seriesId }: { id: string; seriesId: string | null }): string =>
  seriesId ?? id;

// The link of a lesson's own room, as a column next to the lesson.
export const roomUrl = (db: Db) =>
  sql`(${db
    .select({ joinUrl: zoomRooms.joinUrl })
    .from(zoomRooms)
    .where(eq(zoomRooms.bookingId, sql`coalesce(${lessons.seriesId}, ${lessons.id})`))})`
    .mapWith(decodeUrl)
    .as("room_url");

// The one rule for the link of a lesson: its room, or else the shared link. Empty if there is none.
export const linkOf = (room: string | null, sharedUrl: string): string => room ?? sharedUrl;

async function openRoom(env: ApiEnv, zoom: Zoom, bookingId: string): Promise<Room> {
  const lesson = await openDb(env.DB)
    .select({ kind: lessons.kind })
    .from(lessons)
    .where(or(eq(lessons.id, bookingId), eq(lessons.seriesId, bookingId)))
    .limit(1)
    .get();
  if (!lesson) throw new Error("The lesson of a room is missing");
  const room = await zoom.create(lesson.kind);
  if (hasPasscode(room)) return room;
  await discard(zoom, room);
  throw new ZoomError("refused", "no_passcode");
}

// Nobody has the link of this room, so it does no harm if it stays.
async function discard(zoom: Zoom, { meetingId }: Room): Promise<void> {
  try {
    await zoom.remove(meetingId);
  } catch (error) {
    reportNow("ZoomRooms.discard", tagOf(error));
  }
}

// The link that a booking's events have to show. With own rooms, a booking without a room gets one
// first. It is stored at once, so whoever asks again gets the same.
export async function ensureLink(
  env: ApiEnv,
  { rooms, accountId, zoom }: LinkedZoom,
  bookingId: string,
): Promise<string> {
  const db = openDb(env.DB);
  const read = () =>
    db
      .select({ joinUrl: zoomRooms.joinUrl })
      .from(zoomRooms)
      .where(eq(zoomRooms.bookingId, bookingId))
      .get();
  const present = await read();
  if (present) return present.joinUrl;
  if (rooms === "shared") return linkOf(null, (await readRules(env)).zoomUrl);
  if (!zoom || accountId === null) throw new ZoomError("disconnected", "not_linked");
  const room = await openRoom(env, zoom, bookingId);
  const kept = await db
    .insert(zoomRooms)
    .values({ bookingId, ...room, accountId, createdAt: env.now() })
    .onConflictDoNothing()
    .returning({ joinUrl: zoomRooms.joinUrl })
    .get();
  if (kept) return kept.joinUrl;
  // Another job of the same series was faster.
  await discard(zoom, room);
  const first = await read();
  if (!first) throw new ZoomError("unclear", "room_missing");
  return first.joinUrl;
}
