/** D1: accounts only. What OAuth issues lives in KV, the world in `WorldDO`. */

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const sponsors = sqliteTable("sponsors", {
  githubId: integer("github_id").primaryKey(),
  sponsorId: text("sponsor_id").notNull().unique(),
  createdAtMs: integer("created_at_ms").notNull(),
});
