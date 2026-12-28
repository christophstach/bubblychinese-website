import type { FailureTag } from "@bubblychinese/contracts";
import { type Context, Effect, Layer, Logger } from "effect";
import { InvalidJobPayloadError } from "./calendar/payload";
import { Failure } from "./failure";

// Everything that can appear in the log as the place of a failure. A closed list of fixed names, so
// no address, token or ID can slip in.
export type OperationName =
  | "AdminLessons.book"
  | "AdminLessons.list"
  | "AdminLessons.plan"
  | "AdminLessons.read"
  | "AdminLessons.times"
  | "AdminLessons.today"
  | "Attempts.exchange"
  | "Attendance.mark"
  | "Attendance.settle"
  | "Attendance.undo"
  | "Auth.completeRecovery"
  | "Auth.enrollWithGoogle"
  | "Auth.enrollWithPassword"
  | "Auth.linkGoogle"
  | "Auth.methods"
  | "Auth.requestRecovery"
  | "Auth.setPassword"
  | "Auth.signIn"
  | "Auth.signInWithGoogle"
  | "Auth.signOut"
  | "Auth.unlinkMethod"
  | "CalendarConnection.choose"
  | "CalendarConnection.start"
  | "CalendarConnection.status"
  | "Directory.change"
  | "Directory.create"
  | "Directory.list"
  | "Directory.profile"
  | "Directory.read"
  | "GuestLessons.book"
  | "GuestLessons.cancel"
  | "GuestLessons.move"
  | "GuestLessons.moveTimes"
  | "GuestLessons.read"
  | "GuestLessons.terms"
  | "GuestLessons.times"
  | "Identity.me"
  | "Introductions.read"
  | "Introductions.set"
  | "Invitations.history"
  | "Invitations.issue"
  | "Invitations.revoke"
  | "LessonChanges.cancel"
  | "LessonChanges.move"
  | "Lessons.book"
  | "Lessons.mine"
  | "Lessons.plan"
  | "Lessons.terms"
  | "Lessons.times"
  | "Orders.cancel"
  | "Orders.confirm"
  | "Orders.list"
  | "Orders.mine"
  | "Orders.place"
  | "Orders.placeMine"
  | "Orders.read"
  | "Packages.add"
  | "Packages.beyond"
  | "Packages.change"
  | "Packages.forStudent"
  | "Packages.mine"
  | "Packages.myExpiring"
  | "Recovery.createLink"
  | "Removal.remove"
  | "Resolutions.resolve"
  | "Rules.read"
  | "Rules.save"
  | "SeriesChanges.changeRest"
  | "SeriesChanges.planRest"
  | "Settings.read"
  | "Settings.save"
  | "ZoomConnection.choose"
  | "ZoomConnection.link"
  | "ZoomConnection.status"
  | "ZoomConnection.unlink"
  | "Api.answer"
  | "Api.readBindings"
  | "Auth.returnFromGoogle"
  | "CalendarConnection.list"
  | "CalendarConnection.returnFromGoogle"
  | "CalendarJobs.attempt"
  | "CalendarJobs.openRoom"
  | "CalendarJobs.run"
  | "CalendarWatch.readEventTime"
  | "CalendarWatch.readPage"
  | "CalendarWatch.readRestJob"
  | "Mail.fail"
  | "Mail.retry"
  | "RequestLimit.check"
  | "Schedule.bootstrap"
  | "Schedule.calendarJobs"
  | "Schedule.calendarWatch"
  | "Schedule.cleanUp"
  | "Schedule.mail"
  | "Schedule.recoveries"
  | "ZoomRooms.discard";

// JSON like Logger.consoleJson, but errors and warnings keep their level. Cloudflare takes it from
// the console method, and errors are searched by it. Built once, because it holds nothing.
export const LOGGING: Context.Context<never> = Effect.runSync(
  Effect.scoped(Layer.build(Logger.layer([Logger.withLeveledConsole(Logger.formatJson)]))),
);

// What an unexpected error is called outside. Its message can repeat addresses, tokens or query
// values, so the error itself never gets any further.
export function tagOf(error: unknown): FailureTag {
  if (error instanceof Failure) return error.tag;
  return error instanceof InvalidJobPayloadError ? "Validation" : "TemporaryFailure";
}

// Writes a failure to the Worker's log. The request ID is the one its answer shows.
export function report(
  operation: OperationName,
  failure: FailureTag,
  requestId?: string,
): Effect.Effect<void> {
  // Mail that is tried again needs nobody yet.
  const entry =
    operation === "Mail.retry"
      ? Effect.logWarning("Operation will be repeated")
      : Effect.logError("Operation failed");
  return Effect.annotateLogs(entry, {
    operation,
    failure,
    ...(requestId === undefined ? {} : { requestId }),
  });
}

// For code that doesn't run as an Effect.
export const reportNow = (operation: OperationName, failure: FailureTag): void => {
  Effect.runSync(Effect.provideContext(report(operation, failure), LOGGING));
};
