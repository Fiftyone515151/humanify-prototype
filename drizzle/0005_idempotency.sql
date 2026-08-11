CREATE TABLE `idempotency_records` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`route_key` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`request_hash` text NOT NULL,
	`response_status` integer,
	`response_json` text,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`expires_at` text NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX `idempotency_unique` ON `idempotency_records` (`organization_id`,`actor_id`,`route_key`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idempotency_expiry_idx` ON `idempotency_records` (`expires_at`);--> statement-breakpoint
CREATE TRIGGER idempotency_status_check
BEFORE INSERT ON idempotency_records
WHEN NEW.status NOT IN ('processing','completed')
BEGIN SELECT RAISE(ABORT, 'invalid idempotency status'); END;
