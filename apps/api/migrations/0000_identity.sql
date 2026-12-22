CREATE TABLE `assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`teacher_id` text NOT NULL,
	`student_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "assignment_dates" CHECK("assignments"."ends_at">="assignments"."starts_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `live_assignment` ON `assignments` (`teacher_id`,`student_id`) WHERE "assignments"."ends_at" is null;--> statement-breakpoint
CREATE INDEX `student_assignments` ON `assignments` (`student_id`);--> statement-breakpoint
CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`invitation_id` text NOT NULL,
	`version` integer NOT NULL,
	`portal` text NOT NULL,
	`browser_digest` text NOT NULL,
	`oauth_digest` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	FOREIGN KEY (`invitation_id`,`version`) REFERENCES `invitations`(`id`,`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attempts_browser_digest_unique` ON `attempts` (`browser_digest`);--> statement-breakpoint
CREATE UNIQUE INDEX `attempts_oauth_digest_unique` ON `attempts` (`oauth_digest`);--> statement-breakpoint
CREATE INDEX `attempt_invite` ON `attempts` (`invitation_id`);--> statement-breakpoint
CREATE INDEX `attempt_expiry` ON `attempts` (`expires_at`);--> statement-breakpoint
CREATE TABLE `audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`created_at` integer NOT NULL,
	`reason` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_target` ON `audit` (`target`,`created_at`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_key` text NOT NULL,
	`student_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `contact_search` ON `contacts` (`email_key`,`student_id`);--> statement-breakpoint
CREATE INDEX `contact_owner` ON `contacts` (`student_id`);--> statement-breakpoint
CREATE TABLE `invitation_contacts` (
	`invitation_id` text NOT NULL,
	`contact_id` text NOT NULL,
	PRIMARY KEY(`invitation_id`, `contact_id`),
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text,
	`purpose` text NOT NULL,
	`email` text NOT NULL,
	`version` integer NOT NULL,
	`digest` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	`accepted_at` integer,
	`accepted_by` text,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`accepted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "recipient" CHECK("invitations"."email"=lower(trim("invitations"."email"))),
	CONSTRAINT "accepted" CHECK(("invitations"."accepted_at" is null)=("invitations"."accepted_by" is null) and ("invitations"."revoked_at" is null or "invitations"."accepted_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invitations_digest_unique` ON `invitations` (`digest`);--> statement-breakpoint
CREATE UNIQUE INDEX `invitation_version` ON `invitations` (`id`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `student_version` ON `invitations` (`student_id`,`purpose`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `staff_version` ON `invitations` (`email`,`version`) WHERE "invitations"."student_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `open_student` ON `invitations` (`student_id`,`purpose`) WHERE "invitations"."revoked_at" is null and "invitations"."accepted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `open_staff` ON `invitations` (`email`) WHERE "invitations"."revoked_at" is null and "invitations"."accepted_at" is null and "invitations"."student_id" is null;--> statement-breakpoint
CREATE INDEX `invite_expiry` ON `invitations` (`expires_at`);--> statement-breakpoint
CREATE TABLE `operations` (
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`created_at` integer NOT NULL,
	`key` text NOT NULL,
	`fingerprint` text NOT NULL,
	`result` text NOT NULL,
	PRIMARY KEY(`actor`, `action`, `target`, `key`)
);
--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`delivery_key` text NOT NULL,
	`invitation_id` text,
	`user_id` text,
	`purpose` text NOT NULL,
	`version` integer NOT NULL,
	`ciphertext` text,
	`state` text DEFAULT 'queued' NOT NULL,
	`retries` integer DEFAULT 0 NOT NULL,
	`next_attempt` integer NOT NULL,
	`lease_id` text,
	`lease_until` integer,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "recipient_reference" CHECK(("outbox"."user_id" is null)<>("outbox"."invitation_id" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `outbox_delivery_key_unique` ON `outbox` (`delivery_key`);--> statement-breakpoint
CREATE INDEX `due_mail` ON `outbox` (`state`,`next_attempt`);--> statement-breakpoint
CREATE INDEX `mail_expiry` ON `outbox` (`expires_at`);--> statement-breakpoint
CREATE INDEX `invite_mail` ON `outbox` (`invitation_id`);--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `limit_expiry` ON `rate_limits` (`expires_at`);--> statement-breakpoint
CREATE TABLE `roles` (
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `role`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "role_type" CHECK("roles"."role" in ('member','teacher','admin'))
);
--> statement-breakpoint
CREATE TABLE `students` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`enforce_credits` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "student_status" CHECK("students"."status" in ('active','pending','suspended')),
	CONSTRAINT "credit_policy" CHECK("students"."enforce_credits" in (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `students_user_id_unique` ON `students` (`user_id`);--> statement-breakpoint
CREATE TABLE `teachers` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teachers_user_id_unique` ON `teachers` (`user_id`);--> statement-breakpoint
CREATE TABLE `write_guard` (
	`affected` integer NOT NULL,
	CONSTRAINT "write_matched" CHECK("write_guard"."affected">0)
);
--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `provider_subject` ON `account` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`audience` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "portal" CHECK("session"."audience" in ('members','admin'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_expiry` ON `session` (`expires_at`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`pending_attempt_id` text,
	FOREIGN KEY (`pending_attempt_id`) REFERENCES `attempts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "normalized_login" CHECK("user"."email"=lower(trim("user"."email")))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE INDEX `pending_attempt` ON `user` (`pending_attempt_id`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE INDEX `verification_expiry` ON `verification` (`expires_at`);--> statement-breakpoint
CREATE TRIGGER session_identity BEFORE UPDATE OF created_at, audience, user_id ON session
WHEN NEW.created_at <> OLD.created_at OR NEW.audience <> OLD.audience OR NEW.user_id <> OLD.user_id
BEGIN
 SELECT RAISE(ABORT, 'immutable session identity');
END;
