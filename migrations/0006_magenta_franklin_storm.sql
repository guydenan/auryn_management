CREATE TABLE `billing_invoices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`green_invoice_document_id` text NOT NULL,
	`green_invoice_document_url` text,
	`status` text DEFAULT 'Sent' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`paid_at` text,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `events` ADD `billing_invoice_id` integer REFERENCES billing_invoices(id);--> statement-breakpoint
ALTER TABLE `orders` DROP COLUMN `green_invoice_document_id`;--> statement-breakpoint
ALTER TABLE `orders` DROP COLUMN `green_invoice_document_url`;