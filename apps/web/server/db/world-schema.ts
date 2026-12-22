/**
 * `WorldDO` SQLite. Drizzle cannot express `WITHOUT ROWID`, without which every insert would
 * write two rows: add it by hand to the SQL of each migration that creates a table.
 */

import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const worldMeta = sqliteTable("world_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const worldGround = sqliteTable("world_ground", {
  h3: text("h3").primaryKey(),
  alive: integer("alive").notNull(),
  value: text("value").notNull(),
});

export const worldCharted = sqliteTable(
  "world_charted",
  { nodeId: text("node_id").notNull(), h3: text("h3").notNull() },
  (table) => [primaryKey({ columns: [table.nodeId, table.h3] })],
);
