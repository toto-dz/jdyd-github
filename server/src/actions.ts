// Actions for جديد GitHub — an Arabic discovery feed of new, starred,
// rising GitHub projects.
//
// Data comes from the public GitHub Search API (unauthenticated): several
// category queries over recently-created repositories sorted by stars.
// `refreshFeed` fetches, dedupes, copies owner avatars into owned blobs,
// translates new descriptions to Arabic (cached per repo), and saves the
// snapshot through `refreshData` so a failed fetch never wipes stored rows.
// `getFeed` serves stored rows and refreshes inline when empty or stale.

import {
  defineAction,
  refreshData,
  refreshStatus,
  refreshStatusSchema,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { and, eq, inArray, notInArray, or } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const REFRESH_KEY = "github-feed";
const STALE_MS = 20 * 60 * 60 * 1000;

type CategoryId = "week" | "month" | "design" | "ai" | "devtools";

interface CategoryQuery {
  category: CategoryId;
  /** Builds the GitHub search query from a date `daysAgo` before today. */
  build: (daysAgo: (days: number) => string) => string;
  perPage: number;
}

const CATEGORY_QUERIES: CategoryQuery[] = [
  {
    category: "week",
    build: (d) => `created:>${d(7)} stars:>20 fork:false`,
    perPage: 24,
  },
  {
    category: "month",
    build: (d) => `created:>${d(30)} stars:>200 fork:false`,
    perPage: 24,
  },
  {
    category: "design",
    build: (d) => `topic:design created:>${d(90)} stars:>30 fork:false`,
    perPage: 15,
  },
  {
    category: "design",
    build: (d) => `topic:ui created:>${d(90)} stars:>30 fork:false`,
    perPage: 15,
  },
  {
    category: "ai",
    build: (d) => `topic:ai created:>${d(45)} stars:>50 fork:false`,
    perPage: 15,
  },
  {
    category: "ai",
    build: (d) => `topic:ai-agent created:>${d(45)} stars:>50 fork:false`,
    perPage: 15,
  },
  {
    category: "devtools",
    build: (d) => `topic:developer-tools created:>${d(60)} stars:>50 fork:false`,
    perPage: 15,
  },
  {
    category: "devtools",
    build: (d) => `topic:cli created:>${d(60)} stars:>100 fork:false`,
    perPage: 15,
  },
];

interface GhRepo {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string; id: number; avatar_url: string };
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  topics?: string[];
  license: { spdx_id: string | null } | null;
  created_at: string;
  pushed_at: string;
}

interface FeedRepo extends GhRepo {
  categories: CategoryId[];
}

const repoResponse = z.object({
  id: z.number(),
  fullName: z.string(),
  name: z.string(),
  ownerLogin: z.string(),
  avatarUrl: z.string().nullable(),
  description: z.string().nullable(),
  descriptionAr: z.string().nullable(),
  htmlUrl: z.string(),
  language: z.string().nullable(),
  stars: z.number(),
  forks: z.number(),
  openIssues: z.number(),
  topics: z.array(z.string()),
  categories: z.array(z.string()),
  license: z.string().nullable(),
  createdAtGh: z.string(),
  pushedAtGh: z.string(),
  inFeed: z.boolean(),
  favorite: z.boolean(),
});

export const Actions = {
  getFeed: defineAction({
    description:
      "Returns the stored GitHub discovery feed (new and rising starred projects by category) with the user's favorites and refresh status; refreshes from GitHub first when empty or stale.",
    request: z.object({}),
    response: z.object({
      repos: z.array(repoResponse),
      status: refreshStatusSchema,
    }),
    async handler(ctx) {
      const status = await refreshStatus(ctx, REFRESH_KEY);
      const stale =
        !status.asOf || Date.now() - new Date(status.asOf).getTime() > STALE_MS;
      if (stale && !status.running) {
        // Serve stored rows with the recorded failure if GitHub is down.
        await refreshFeed(ctx).catch(() => undefined);
      }
      return loadFeed(ctx);
    },
  }),

  refreshFeed: defineAction({
    description:
      "Fetches the newest trending GitHub projects now (new this week/month, design, AI, developer tools) and updates the stored feed.",
    request: z.object({}),
    response: z.object({ status: refreshStatusSchema, repoCount: z.number() }),
    async handler(ctx) {
      const result = await refreshFeed(ctx);
      ctx.invalidateQueries();
      return result;
    },
  }),

  toggleFavorite: defineAction({
    description:
      "Saves a repository to the user's favorites, or removes it if already saved.",
    request: z.object({ repoId: z.number().int().positive() }),
    response: z.object({ repoId: z.number(), favorite: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [repo] = await db
        .select({ id: schema.repos.id })
        .from(schema.repos)
        .where(eq(schema.repos.id, args.repoId))
        .limit(1);
      if (!repo) throw new Error("هذا المشروع لم يعد متاحًا في القائمة.");
      const [existing] = await db
        .select()
        .from(schema.favorites)
        .where(eq(schema.favorites.repoId, args.repoId))
        .limit(1);
      if (existing) {
        await db
          .delete(schema.favorites)
          .where(eq(schema.favorites.repoId, args.repoId));
        ctx.invalidateQueries();
        return { repoId: args.repoId, favorite: false };
      }
      await db.insert(schema.favorites).values({ repoId: args.repoId });
      ctx.invalidateQueries();
      return { repoId: args.repoId, favorite: true };
    },
  }),
} satisfies ActionsModule;

async function loadFeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const favRows = await db.select().from(schema.favorites);
  const favIds = new Set(favRows.map((f) => f.repoId));
  const rows =
    favIds.size > 0
      ? await db
          .select()
          .from(schema.repos)
          .where(
            or(
              eq(schema.repos.inFeed, 1),
              inArray(schema.repos.id, [...favIds]),
            ),
          )
      : await db.select().from(schema.repos).where(eq(schema.repos.inFeed, 1));

  const repos = await Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      fullName: row.fullName,
      name: row.name,
      ownerLogin: row.ownerLogin,
      avatarUrl: row.avatarKey
        ? await ctx.blobs.getUrl(row.avatarKey).catch(() => null)
        : null,
      description: row.description,
      descriptionAr: row.descriptionAr,
      htmlUrl: row.htmlUrl,
      language: row.language,
      stars: row.stars,
      forks: row.forks,
      openIssues: row.openIssues,
      topics: parseStringArray(row.topics),
      categories: parseStringArray(row.categories),
      license: row.license,
      createdAtGh: row.createdAtGh,
      pushedAtGh: row.pushedAtGh,
      inFeed: row.inFeed === 1,
      favorite: favIds.has(row.id),
    })),
  );
  repos.sort((a, b) => b.stars - a.stars);
  return { repos, status: await refreshStatus(ctx, REFRESH_KEY) };
}

function parseStringArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

async function refreshFeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  let repoCount = 0;
  const status = await refreshData(ctx, REFRESH_KEY, {
    label: "مشاريع GitHub",
    timeoutMs: 240_000,
    fetch: async (signal) => {
      const feed = await fetchCategories(signal);
      if (feed.length === 0) throw new Error("GitHub returned no projects");
      // Reuse cached translations and avatars from the stored snapshot.
      const existing = await db.select().from(schema.repos);
      const byId = new Map(existing.map((r) => [r.id, r]));
      const avatarByOwner = new Map<number, string>();
      for (const row of existing) {
        if (row.avatarKey) avatarByOwner.set(row.ownerId, row.avatarKey);
      }
      const [translations, avatars] = await Promise.all([
        translateNew(ctx, feed, byId),
        copyAvatars(ctx, feed, avatarByOwner, signal),
      ]);
      return { feed, translations, avatars };
    },
    save: async ({ feed, translations, avatars }) => {
      repoCount = feed.length;
      const now = new Date();
      const favRows = await db
        .select({ repoId: schema.favorites.repoId })
        .from(schema.favorites);
      const favIds = favRows.map((f) => f.repoId);
      const statements: BatchItem<"sqlite">[] = [
        db.update(schema.repos).set({ inFeed: 0 }),
      ];
      for (const repo of feed) {
        const values = {
          id: repo.id,
          fullName: repo.full_name,
          name: repo.name,
          ownerLogin: repo.owner.login,
          ownerId: repo.owner.id,
          avatarKey: avatars.get(repo.owner.id) ?? null,
          description: repo.description,
          descriptionAr: translations.get(repo.id) ?? null,
          htmlUrl: repo.html_url,
          language: repo.language,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          openIssues: repo.open_issues_count,
          topics: JSON.stringify(repo.topics ?? []),
          categories: JSON.stringify(repo.categories),
          license:
            repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION"
              ? repo.license.spdx_id
              : null,
          createdAtGh: repo.created_at,
          pushedAtGh: repo.pushed_at,
          inFeed: 1,
          fetchedAt: now,
        };
        statements.push(
          db
            .insert(schema.repos)
            .values(values)
            .onConflictDoUpdate({ target: schema.repos.id, set: values }),
        );
      }
      // Drop repos that fell out of the feed, unless the user saved them.
      statements.push(
        favIds.length > 0
          ? db
              .delete(schema.repos)
              .where(
                and(
                  eq(schema.repos.inFeed, 0),
                  notInArray(schema.repos.id, favIds),
                ),
              )
          : db.delete(schema.repos).where(eq(schema.repos.inFeed, 0)),
      );
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
    },
  });
  return { status, repoCount };
}

async function fetchCategories(signal: AbortSignal): Promise<FeedRepo[]> {
  const daysAgo = (days: number) =>
    new Date(Date.now() - days * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
  const byId = new Map<number, FeedRepo>();
  // Sequential: unauthenticated GitHub search allows ~10 requests/minute.
  for (const { category, build, perPage } of CATEGORY_QUERIES) {
    const params = new URLSearchParams({
      q: build(daysAgo),
      sort: "stars",
      order: "desc",
      per_page: String(perPage),
    });
    const res = await fetch(
      `https://api.github.com/search/repositories?${params}`,
      {
        signal,
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "jdyd-github-space",
        },
      },
    );
    if (!res.ok) {
      throw new Error(
        res.status === 403 || res.status === 429
          ? "GitHub rate limit reached"
          : `GitHub search failed (${res.status})`,
      );
    }
    const data = (await res.json()) as { items?: GhRepo[] };
    for (const item of data.items ?? []) {
      const existing = byId.get(item.id);
      if (existing) {
        if (!existing.categories.includes(category)) {
          existing.categories.push(category);
        }
      } else {
        byId.set(item.id, { ...item, categories: [category] });
      }
    }
  }
  return [...byId.values()];
}

const translationSchema = z.object({
  items: z.array(z.object({ id: z.number(), ar: z.string() })),
});

/** Arabic summaries for descriptions not already translated; failures keep English. */
async function translateNew(
  ctx: Ctx,
  feed: FeedRepo[],
  existingById: Map<number, typeof schema.repos.$inferSelect>,
): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  const pending: { id: number; description: string }[] = [];
  for (const repo of feed) {
    const desc = repo.description?.trim();
    if (!desc) continue;
    const cached = existingById.get(repo.id);
    if (cached?.descriptionAr && cached.description === repo.description) {
      result.set(repo.id, cached.descriptionAr);
    } else {
      pending.push({ id: repo.id, description: desc.slice(0, 300) });
    }
  }
  const batches: { id: number; description: string }[][] = [];
  for (let i = 0; i < pending.length; i += 25) {
    batches.push(pending.slice(i, i + 25));
  }
  await Promise.all(
    batches.map(async (batch) => {
      try {
        const out = await ctx.inference.complete(
          "Translate each GitHub repository description into concise, natural Modern Standard Arabic (one sentence). Keep product, library and technology names in Latin script. Return every item with its id unchanged.\n" +
            JSON.stringify(batch),
          { schema: translationSchema, timeout_secs: 60 },
        );
        for (const item of out.items) {
          if (item.ar.trim()) result.set(item.id, item.ar.trim());
        }
      } catch {
        // Translation is an enhancement; the English description still shows.
      }
    }),
  );
  return result;
}

/** Copies owner avatars into owned blobs once; returns ownerId -> blob key. */
async function copyAvatars(
  ctx: Ctx,
  feed: FeedRepo[],
  known: Map<number, string>,
  signal: AbortSignal,
): Promise<Map<number, string>> {
  const result = new Map(known);
  const owners = new Map<number, string>();
  for (const repo of feed) {
    if (!result.has(repo.owner.id)) {
      owners.set(repo.owner.id, repo.owner.avatar_url);
    }
  }
  const entries = [...owners.entries()];
  for (let i = 0; i < entries.length; i += 16) {
    await Promise.all(
      entries.slice(i, i + 16).map(async ([ownerId, avatarUrl]) => {
        const key = `avatar-${ownerId}`;
        try {
          const head = await ctx.blobs.head(key).catch(() => null);
          if (head) {
            result.set(ownerId, key);
            return;
          }
          const sep = avatarUrl.includes("?") ? "&" : "?";
          const res = await fetch(`${avatarUrl}${sep}s=96`, { signal });
          if (!res.ok) return;
          const contentType = res.headers.get("content-type") ?? "";
          if (!contentType.startsWith("image/")) return;
          const bytes = await res.arrayBuffer();
          if (bytes.byteLength === 0 || bytes.byteLength > 512_000) return;
          await ctx.blobs.put(key, bytes, { contentType });
          result.set(ownerId, key);
        } catch {
          // Monogram fallback renders when the avatar is missing.
        }
      }),
    );
  }
  return result;
}
