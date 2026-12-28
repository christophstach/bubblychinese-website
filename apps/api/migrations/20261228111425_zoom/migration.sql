CREATE TABLE `zoom_connection` (
	`id` integer PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`client_id` text NOT NULL,
	`sealed_secret` text NOT NULL,
	`state` text DEFAULT 'connected' NOT NULL,
	`rooms` text DEFAULT 'shared' NOT NULL,
	CONSTRAINT "single_zoom" CHECK("id"=1),
	CONSTRAINT "zoom_state" CHECK("state" in ('connected','disconnected')),
	CONSTRAINT "zoom_choice" CHECK("rooms" in ('shared','own'))
);
--> statement-breakpoint
CREATE TABLE `zoom_rooms` (
	`booking_id` text PRIMARY KEY NOT NULL,
	`meeting_id` integer NOT NULL,
	`join_url` text NOT NULL,
	`account_id` text NOT NULL,
	`created_at` integer NOT NULL
);
