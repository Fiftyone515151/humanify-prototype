CREATE TABLE `finish_operations` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`user_id` text NOT NULL,
	`route` text NOT NULL,
	`window_started_at` integer NOT NULL,
	`count` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `skill_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`skill_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `skill_runs_conversation_idx` ON `skill_runs` (`conversation_id`);--> statement-breakpoint
ALTER TABLE `conversations` ADD `skill_run_id` text;--> statement-breakpoint
ALTER TABLE `conversations` ADD `active_finish_operation_id` text;--> statement-breakpoint
ALTER TABLE `model_calls` ADD `skill_run_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `memories_supersedes_unique` ON `memories` (`supersedes_id`);--> statement-breakpoint
CREATE TRIGGER finish_operation_claim_check
BEFORE INSERT ON finish_operations
WHEN NOT EXISTS (
  SELECT 1 FROM conversations
  WHERE id = NEW.conversation_id AND status = 'active' AND active_finish_operation_id IS NULL
)
BEGIN SELECT RAISE(ABORT, 'finish operation already active'); END;--> statement-breakpoint
CREATE TRIGGER memories_supersede_scope_check
BEFORE INSERT ON memories
WHEN NEW.supersedes_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM memories old
  WHERE old.id = NEW.supersedes_id
    AND old.organization_id = NEW.organization_id
    AND old.scope = NEW.scope
    AND old.client_id IS NEW.client_id
    AND old.project_id IS NEW.project_id
    AND old.status = 'superseded'
)
BEGIN SELECT RAISE(ABORT, 'invalid Knowledge supersede scope'); END;--> statement-breakpoint
CREATE TRIGGER model_calls_purpose_insert_check
BEFORE INSERT ON model_calls
WHEN NEW.purpose NOT IN ('chat','clarification','reflection','skill_generate','skill_validate')
BEGIN SELECT RAISE(ABORT, 'invalid model_calls purpose'); END;--> statement-breakpoint
CREATE TRIGGER model_calls_purpose_update_check
BEFORE UPDATE OF purpose ON model_calls
WHEN NEW.purpose NOT IN ('chat','clarification','reflection','skill_generate','skill_validate')
BEGIN SELECT RAISE(ABORT, 'invalid model_calls purpose'); END;--> statement-breakpoint
CREATE TRIGGER model_calls_category_insert_check
BEFORE INSERT ON model_calls
WHEN NEW.category NOT IN ('chats','skills')
BEGIN SELECT RAISE(ABORT, 'invalid model_calls category'); END;--> statement-breakpoint
CREATE TRIGGER model_calls_category_update_check
BEFORE UPDATE OF category ON model_calls
WHEN NEW.category NOT IN ('chats','skills')
BEGIN SELECT RAISE(ABORT, 'invalid model_calls category'); END;
