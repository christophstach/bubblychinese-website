CREATE TABLE `attention` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`lesson_id` text,
	`details` text NOT NULL,
	`seen_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attention_kind" CHECK("attention"."kind" in ('failed-booking','failed-move','unclear-event','paid-cancellation','overlap','moved-in-google','deleted-in-google','declined','calendar-unreachable'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `open_attention` ON `attention` (`kind`,coalesce(`lesson_id`,'')) WHERE "attention"."resolved_at" is null;--> statement-breakpoint
CREATE TABLE `calendar_connection` (
	`id` integer PRIMARY KEY NOT NULL,
	`google_account` text NOT NULL,
	`calendar_id` text,
	`calendar_name` text,
	`sealed_token` text NOT NULL,
	`state` text DEFAULT 'connected' NOT NULL,
	`checked_at` integer,
	`watch_since` integer,
	`watch_page` text,
	CONSTRAINT "single_connection" CHECK("calendar_connection"."id"=1),
	CONSTRAINT "connection_state" CHECK("calendar_connection"."state" in ('connected','disconnected'))
);
--> statement-breakpoint
CREATE TABLE `calendar_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`lesson_id` text,
	`series_id` text,
	`payload` text NOT NULL,
	`state` text DEFAULT 'queued' NOT NULL,
	`retries` integer DEFAULT 0 NOT NULL,
	`next_attempt` integer NOT NULL,
	`lease_id` text,
	`lease_until` integer,
	`deadline` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "job_kind" CHECK("calendar_jobs"."kind" in ('create','move','cancel','rest','zoom')),
	CONSTRAINT "job_state" CHECK("calendar_jobs"."state" in ('queued','done','failed','unclear')),
	CONSTRAINT "job_rest_series" CHECK("calendar_jobs"."kind"<>'rest' or "calendar_jobs"."series_id" is not null)
);
--> statement-breakpoint
CREATE INDEX `due_job` ON `calendar_jobs` (`state`,`next_attempt`);--> statement-breakpoint
CREATE INDEX `job_lesson` ON `calendar_jobs` (`lesson_id`);--> statement-breakpoint
CREATE INDEX `job_series` ON `calendar_jobs` (`series_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `open_rest` ON `calendar_jobs` (`series_id`) WHERE "calendar_jobs"."kind"='rest' and "calendar_jobs"."state" in ('queued','unclear');--> statement-breakpoint
CREATE TABLE `introductions` (
	`email_key` text NOT NULL,
	`kind` text NOT NULL,
	`lesson_id` text,
	PRIMARY KEY(`email_key`, `kind`),
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "introduction_kind" CHECK("introductions"."kind" in ('call','trial'))
);
--> statement-breakpoint
CREATE INDEX `introduction_lesson` ON `introductions` (`lesson_id`);--> statement-breakpoint
CREATE TABLE `lessons` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`student_id` text,
	`contact_id` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`timezone` text NOT NULL,
	`cutoff_hours` integer NOT NULL,
	`goals` text,
	`payment_method` text,
	`series_id` text,
	`package_id` text,
	`event_id` text NOT NULL,
	`occurrence_at` integer,
	`state` text DEFAULT 'holding' NOT NULL,
	`outcome` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "lesson_kind" CHECK("lessons"."kind" in ('call','trial','lesson')),
	CONSTRAINT "lesson_person" CHECK(("lessons"."student_id" is null)<>("lessons"."contact_id" is null)),
	CONSTRAINT "lesson_times" CHECK("lessons"."ends_at">"lessons"."starts_at"),
	CONSTRAINT "lesson_method" CHECK("lessons"."payment_method" in ('wise','paypal','bank')),
	CONSTRAINT "lesson_state" CHECK("lessons"."state" in ('holding','booked','cancelled','failed')),
	CONSTRAINT "lesson_outcome" CHECK("lessons"."outcome" in ('attended','missed','late'))
);
--> statement-breakpoint
CREATE INDEX `lesson_time` ON `lessons` (`starts_at`);--> statement-breakpoint
CREATE INDEX `lesson_student` ON `lessons` (`student_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `lesson_contact` ON `lessons` (`contact_id`);--> statement-breakpoint
CREATE INDEX `lesson_series` ON `lessons` (`series_id`);--> statement-breakpoint
CREATE INDEX `lesson_package` ON `lessons` (`package_id`);--> statement-breakpoint
CREATE INDEX `lesson_event` ON `lessons` (`event_id`);--> statement-breakpoint
CREATE TABLE `settlements` (
	`id` text PRIMARY KEY NOT NULL,
	`lesson_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount_cents` integer,
	`currency` text,
	`method` text,
	`received_on` text,
	`reason` text,
	`voided_at` integer,
	`void_reason` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "settlement_kind" CHECK("settlements"."kind" in ('payment','package','waiver')),
	CONSTRAINT "settlement_method" CHECK("settlements"."method" in ('wise','paypal','bank')),
	CONSTRAINT "settlement_amount" CHECK("settlements"."amount_cents">0),
	CONSTRAINT "settlement_payment" CHECK("settlements"."kind"<>'payment' or ("settlements"."amount_cents" is not null and "settlements"."currency" is not null and "settlements"."method" is not null and "settlements"."received_on" is not null)),
	CONSTRAINT "settlement_waiver" CHECK("settlements"."kind"<>'waiver' or "settlements"."reason" is not null),
	CONSTRAINT "settlement_void" CHECK(("settlements"."voided_at" is null)=("settlements"."void_reason" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `active_settlement` ON `settlements` (`lesson_id`) WHERE "settlements"."voided_at" is null;--> statement-breakpoint
CREATE TABLE `slots` (
	`lesson_id` text NOT NULL,
	`series_id` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`change_id` text,
	PRIMARY KEY(`lesson_id`, `starts_at`),
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "slot_times" CHECK("slots"."ends_at">"slots"."starts_at" and "slots"."ends_at"-"slots"."starts_at"<=85500000)
);
--> statement-breakpoint
CREATE INDEX `slot_time` ON `slots` (`starts_at`);--> statement-breakpoint
ALTER TABLE `credit_entries` ADD `lesson_id` text REFERENCES lessons(id) CONSTRAINT "entry_lesson" CHECK("kind" not in ('reserve','release','consume') or "lesson_id" is not null) CONSTRAINT "entry_lessons" CHECK(("kind"<>'reserve' or "lessons"=-1) and ("kind"<>'release' or "lessons"=1) and ("kind"<>'consume' or "lessons"=0));--> statement-breakpoint
CREATE INDEX `credit_lesson` ON `credit_entries` (`lesson_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `single_consume` ON `credit_entries` (`lesson_id`) WHERE "credit_entries"."kind"='consume';--> statement-breakpoint
CREATE TRIGGER slots_apart BEFORE INSERT ON slots
WHEN EXISTS (SELECT 1 FROM slots s WHERE s.lesson_id<>NEW.lesson_id
  AND NOT (NEW.change_id IS NOT NULL AND s.series_id IS NOT NULL AND NEW.series_id IS NOT NULL
    AND s.series_id=NEW.series_id AND s.change_id IS NOT NEW.change_id)
  AND s.starts_at>NEW.starts_at-86400000
  AND s.starts_at<NEW.ends_at+900000 AND s.ends_at+900000>NEW.starts_at)
BEGIN SELECT RAISE(ABORT, 'constraint failed: slot taken'); END;
--> statement-breakpoint
CREATE TRIGGER slots_fixed BEFORE UPDATE ON slots
BEGIN
 SELECT RAISE(ABORT, 'immutable slot');
END;
