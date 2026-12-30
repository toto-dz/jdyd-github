// Drizzle schema for the GitHub discovery feed.
//
// `repos` holds the latest snapshot fetched from the GitHub Search API,
// keyed by the GitHub repository id. `in_feed` marks rows that were part of
// the most recent refresh; favorited repos keep their row (in_feed = 0)
// after they drop out of the feed so the saved list never loses them.
// `favorites` is the user's own saved list.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const repos = sqliteTable("repos", {
  id: integer("id").primaryKey(),
  fullName: text("full_name").notNull(),
  name: text("name").notNull(),
  ownerLogin: text("owner_login").notNull(),
  ownerId: integer("owner_id").notNull(),
  avatarKey: text("avatar_key"),
  description: text("description"),
  descriptionAr: text("description_ar"),
  htmlUrl: text("html_url").notNull(),
  language: text("language"),
  stars: integer("stars").notNull(),
  forks: integer("forks").notNull(),
  openIssues: integer("open_issues").notNull(),
  topics: text("topics").notNull(),
  categories: text("categories").notNull(),
  license: text("license"),
  createdAtGh: text("created_at_gh").notNull(),
  pushedAtGh: text("pushed_at_gh").notNull(),
  inFeed: integer("in_feed").notNull().default(1),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

export const favorites = sqliteTable("favorites", {
  repoId: integer("repo_id").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
