CREATE TABLE `credit_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`package_id` text NOT NULL,
	`kind` text NOT NULL,
	`lessons` integer NOT NULL,
	`reason` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`package_id`) REFERENCES `packages`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "credit_kind" CHECK("credit_entries"."kind" in ('grant','reserve','release','consume','correct')),
	CONSTRAINT "grant_adds" CHECK("credit_entries"."kind"<>'grant' or "credit_entries"."lessons">0)
);
--> statement-breakpoint
CREATE INDEX `credit_package` ON `credit_entries` (`package_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `single_grant` ON `credit_entries` (`package_id`) WHERE "credit_entries"."kind"='grant';--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`method` text NOT NULL,
	`offer_id` text NOT NULL,
	`lessons` integer NOT NULL,
	`weeks` integer NOT NULL,
	`amount_cents` integer NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`student_id` text,
	`created_at` integer NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_states" CHECK("orders"."state" in ('pending','paid','cancelled')),
	CONSTRAINT "order_method" CHECK("orders"."method" in ('wise','paypal','bank')),
	CONSTRAINT "order_terms" CHECK("orders"."lessons">0 and "orders"."weeks">0 and "orders"."amount_cents">0),
	CONSTRAINT "order_student" CHECK(("orders"."state"='paid')=("orders"."student_id" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_reference_unique` ON `orders` (`reference`);--> statement-breakpoint
CREATE INDEX `order_state` ON `orders` (`state`,`created_at`);--> statement-breakpoint
CREATE TABLE `packages` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`order_id` text,
	`starts_on` text NOT NULL,
	`last_day` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "package_days" CHECK("packages"."last_day">="packages"."starts_on")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `packages_order_id_unique` ON `packages` (`order_id`);--> statement-breakpoint
CREATE INDEX `package_student` ON `packages` (`student_id`,`expires_at`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`method` text NOT NULL,
	`received_on` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payment_amount" CHECK("payments"."amount_cents">0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_order_id_unique` ON `payments` (`order_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER credit_entries_keep BEFORE UPDATE ON credit_entries
BEGIN
 SELECT RAISE(ABORT, 'immutable credit entry');
END;--> statement-breakpoint
CREATE TRIGGER credit_entries_stay BEFORE DELETE ON credit_entries
BEGIN
 SELECT RAISE(ABORT, 'immutable credit entry');
END;
