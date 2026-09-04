PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_customers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`display_name` text NOT NULL,
	`invoice_name` text,
	`tax_id` text,
	`type` text NOT NULL,
	`street_address` text,
	`city` text,
	`zip` text,
	`phone` text,
	`email` text NOT NULL,
	`commission_rate` real,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_customers`("id", "display_name", "invoice_name", "tax_id", "type", "street_address", "city", "zip", "phone", "email", "commission_rate", "created_at", "updated_at") SELECT "id", "display_name", "invoice_name", "tax_id", "type", "street_address", "city", "zip", "phone", "email", "commission_rate", "created_at", "updated_at" FROM `customers`;--> statement-breakpoint
DROP TABLE `customers`;--> statement-breakpoint
ALTER TABLE `__new_customers` RENAME TO `customers`;--> statement-breakpoint
PRAGMA foreign_keys=ON;