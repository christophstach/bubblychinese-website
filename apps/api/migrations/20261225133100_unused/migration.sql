-- Written by hand. Other tables refer to contacts and students, so both are created anew under their
-- own names. Renaming a copy, as drizzle-kit does, fails because a trigger names students.
PRAGMA defer_foreign_keys=on;--> statement-breakpoint
DROP INDEX `invite_expiry`;--> statement-breakpoint
DROP TABLE `invitation_contacts`;--> statement-breakpoint
CREATE TABLE `contacts_copy` AS SELECT `id`,`name`,`email`,`email_key`,`created_at` FROM `contacts` ORDER BY rowid;--> statement-breakpoint
DROP TABLE `contacts`;--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_key` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `contacts` (`id`,`name`,`email`,`email_key`,`created_at`) SELECT `id`,`name`,`email`,`email_key`,`created_at` FROM `contacts_copy` ORDER BY rowid;--> statement-breakpoint
DROP TABLE `contacts_copy`;--> statement-breakpoint
CREATE INDEX `contact_search` ON `contacts` (`email_key`);--> statement-breakpoint
CREATE TABLE `students_copy` AS SELECT `id`,`user_id`,`name`,`email`,`status`,`created_at` FROM `students` ORDER BY rowid;--> statement-breakpoint
DROP TABLE `students`;--> statement-breakpoint
CREATE TABLE `students` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "student_status" CHECK("students"."status" in ('active','pending','suspended'))
);
--> statement-breakpoint
INSERT INTO `students` (`id`,`user_id`,`name`,`email`,`status`,`created_at`) SELECT `id`,`user_id`,`name`,`email`,`status`,`created_at` FROM `students_copy` ORDER BY rowid;--> statement-breakpoint
DROP TABLE `students_copy`;--> statement-breakpoint
CREATE UNIQUE INDEX `students_user_id_unique` ON `students` (`user_id`);--> statement-breakpoint
CREATE TABLE `settlements_copy` AS SELECT `id`,`lesson_id`,`kind`,`amount_cents`,`currency`,`method`,`received_on`,`reason`,`voided_at`,`created_at` FROM `settlements` ORDER BY rowid;--> statement-breakpoint
DROP TABLE `settlements`;--> statement-breakpoint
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
	`created_at` integer NOT NULL,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "settlement_kind" CHECK("settlements"."kind" in ('payment','package','waiver')),
	CONSTRAINT "settlement_method" CHECK("settlements"."method" in ('wise','paypal','bank')),
	CONSTRAINT "settlement_amount" CHECK("settlements"."amount_cents">0),
	CONSTRAINT "settlement_payment" CHECK("settlements"."kind"<>'payment' or ("settlements"."amount_cents" is not null and "settlements"."currency" is not null and "settlements"."method" is not null and "settlements"."received_on" is not null)),
	CONSTRAINT "settlement_waiver" CHECK("settlements"."kind"<>'waiver' or "settlements"."reason" is not null)
);
--> statement-breakpoint
INSERT INTO `settlements` (`id`,`lesson_id`,`kind`,`amount_cents`,`currency`,`method`,`received_on`,`reason`,`voided_at`,`created_at`) SELECT `id`,`lesson_id`,`kind`,`amount_cents`,`currency`,`method`,`received_on`,`reason`,`voided_at`,`created_at` FROM `settlements_copy` ORDER BY rowid;--> statement-breakpoint
DROP TABLE `settlements_copy`;--> statement-breakpoint
CREATE UNIQUE INDEX `active_settlement` ON `settlements` (`lesson_id`) WHERE "settlements"."voided_at" is null;
