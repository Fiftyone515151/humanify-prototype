CREATE TABLE `skill_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`source_type` text NOT NULL,
	`status` text NOT NULL,
	`definition_json` text,
	`generation_reason` text,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX `skill_drafts_owner_idx` ON `skill_drafts` (`owner_id`,`updated_at`);--> statement-breakpoint
CREATE TRIGGER skill_drafts_status_check
BEFORE INSERT ON skill_drafts
WHEN NEW.status NOT IN ('generating','editable','saved','failed')
BEGIN SELECT RAISE(ABORT, 'invalid skill draft status'); END;
