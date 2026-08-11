ALTER TABLE `skills` ADD `lifecycle` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `skill_runs` ADD `input_fingerprint` text;--> statement-breakpoint
ALTER TABLE `skill_runs` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `skill_runs` ADD `quality_json` text;--> statement-breakpoint
CREATE TABLE `skill_validation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`skill_id` text NOT NULL,
	`skill_version_id` text NOT NULL,
	`source_conversation_id` text,
	`validation_conversation_id` text NOT NULL,
	`input_fingerprint` text NOT NULL,
	`status` text NOT NULL,
	`checks_json` text NOT NULL,
	`score` integer,
	`reviewed_by` text NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text
);--> statement-breakpoint
CREATE INDEX `skill_validation_version_idx` ON `skill_validation_runs` (`skill_version_id`,`status`,`created_at`);--> statement-breakpoint
CREATE TRIGGER skill_validation_status_check
BEFORE INSERT ON skill_validation_runs
WHEN NEW.status NOT IN ('passed','failed')
BEGIN SELECT RAISE(ABORT, 'invalid validation status'); END;--> statement-breakpoint
CREATE TRIGGER skill_validation_distinct_check
BEFORE INSERT ON skill_validation_runs
WHEN NEW.source_conversation_id IS NOT NULL AND NEW.source_conversation_id = NEW.validation_conversation_id
BEGIN SELECT RAISE(ABORT, 'validation must use a different conversation'); END;
