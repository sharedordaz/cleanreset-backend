CREATE TABLE "daily_entries" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "entry_date" DATE NOT NULL,
  "relapse_level" VARCHAR(16) NOT NULL,
  "journal" TEXT NOT NULL DEFAULT '',
  "version" BIGINT NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "daily_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "daily_entries_level_check" CHECK ("relapse_level" IN ('safe','trigger','warning','relapse')),
  CONSTRAINT "daily_entries_journal_length_check" CHECK (char_length("journal") <= 10000),
  CONSTRAINT "daily_entries_version_check" CHECK ("version" > 0),
  CONSTRAINT "daily_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "daily_entries_user_date_key" ON "daily_entries"("user_id", "entry_date");
CREATE INDEX "daily_entries_user_date_desc_idx" ON "daily_entries"("user_id", "entry_date" DESC);

CREATE TABLE "tools" (
  "code" TEXT NOT NULL,
  "relapse_level" VARCHAR(16) NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "icon" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "tools_pkey" PRIMARY KEY ("code"),
  CONSTRAINT "tools_level_check" CHECK ("relapse_level" IN ('safe','trigger','warning','relapse'))
);

CREATE TABLE "daily_entry_tools" (
  "entry_id" UUID NOT NULL,
  "tool_code" TEXT NOT NULL,
  CONSTRAINT "daily_entry_tools_pkey" PRIMARY KEY ("entry_id", "tool_code"),
  CONSTRAINT "daily_entry_tools_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "daily_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "daily_entry_tools_tool_code_fkey" FOREIGN KEY ("tool_code") REFERENCES "tools"("code") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Daily entries and tool catalog. Entry ownership and used-tool associations cascade or remain protected as designed.
