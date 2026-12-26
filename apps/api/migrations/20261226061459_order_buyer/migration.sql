ALTER TABLE `orders` ADD `ordered_by` text REFERENCES students(id);--> statement-breakpoint
CREATE INDEX `order_buyer` ON `orders` (`ordered_by`);