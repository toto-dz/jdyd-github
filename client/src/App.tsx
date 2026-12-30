import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ExternalLink,
  Flame,
  GitFork,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { RefreshStatusLine, SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";

type Repo = ApiResponse<typeof api, "getFeed">["repos"][number];
type Tab = "all" | "week" | "month" | "design" | "ai" | "devtools" | "saved";
type Sort = "stars" | "velocity" | "newest" | "forks";

const TABS: { id: Tab; label: string; icon: typeof Flame }[] = [
  { id: "all", label: "الكل", icon: Sparkles },
  { id: "week", label: "صاعد هذا الأسبوع", icon: Flame },
  { id: "month", label: "نجوم الشهر", icon: Star },
  { id: "design", label: "للمصممين", icon: Palette },
  { id: "ai", label: "ذكاء اصطناعي", icon: Sparkles },
  { id: "devtools", label: "أدوات المطورين", icon: Wrench },
  { id: "saved", label: "المحفوظة", icon: Bookmark },
];

const CATEGORY_LABELS: Record<string, string> = {
  week: "جديد هذا الأسبوع",
  month: "نجوم الشهر",
  design: "للمصممين",
  ai: "ذكاء اصطناعي",
  devtools: "أدوات المطورين",
};

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  Rust: "#dea584",
  Go: "#00ADD8",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#9b9b9b",
  "C#": "#178600",
  Ruby: "#701516",
  PHP: "#4F5D95",
  HTML: "#e34c26",
  CSS: "#663399",
  Shell: "#89e051",
  Dart: "#00B4AB",
  Zig: "#ec915c",
  Lua: "#2C2D72",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Jupyter: "#DA5B0B",
  Markdown: "#8b8b8b",
};

function daysSince(iso: string): number {
  return Math.max(0, (Date.now() - new Date(iso).getTime()) / 86_400_000);
}

function velocity(repo: Repo): number {
  return repo.stars / Math.max(1, daysSince(repo.createdAtGh));
}

function compact(n: number): string {
  if (n >= 1000) {
    const v = n / 1000;
    return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(Math.round(n));
}

function ageLabel(iso: string): string {
  const days = Math.floor(daysSince(iso));
  if (days <= 0) return "اليوم";
  if (days === 1) return "منذ يوم";
  if (days === 2) return "منذ يومين";
  if (days < 7) return `منذ ${days} أيام`;
  if (days < 14) return "منذ أسبوع";
  if (days < 30) return `منذ ${Math.floor(days / 7)} أسابيع`;
  if (days < 60) return "منذ شهر";
  return `منذ ${Math.floor(days / 30)} أشهر`;
}

function Avatar({ repo, size }: { repo: Repo; size: number }) {
  if (repo.avatarUrl) {
    return (
      <img
        src={repo.avatarUrl}
        alt={`صورة ${repo.ownerLogin}`}
        width={size}
        height={size}
        className="shrink-0 rounded-[22%] border border-[var(--border)] object-cover"
        style={{ width: size, height: size }}
        loading="lazy"
      />
    );
  }
  return (
    <div
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-[22%] bg-[var(--accent)] font-bold text-[var(--on-accent)]"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {repo.ownerLogin.slice(0, 1).toUpperCase()}
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("all");
  const [sort, setSort] = useState<Sort>("velocity");
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  const feed = useQuery({
    queryKey: ["feed"],
    queryFn: () => api.getFeed({}),
  });
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["feed"] });

  const refresh = useMutation({
    mutationFn: () => api.refreshFeed({}),
    onError: () => {},
    onSuccess: (data) =>
      setNotice(`تم التحديث: ${data.repoCount} مشروعًا في القائمة الآن.`),
    onSettled: invalidate,
  });

  const toggleFav = useMutation({
    mutationFn: (repoId: number) => api.toggleFavorite({ repoId }),
    onError: () => setNotice("تعذّر حفظ المشروع، حاول مرة أخرى."),
    onSettled: invalidate,
  });

  const repos = useMemo(() => feed.data?.repos ?? [], [feed.data]);
  const inFeed = useMemo(() => repos.filter((r) => r.inFeed), [repos]);
  const savedCount = repos.filter((r) => r.favorite).length;

  const spotlight = useMemo(() => {
    const week = inFeed.filter((r) => r.categories.includes("week"));
    const pool = week.length > 0 ? week : inFeed;
    return [...pool].sort((a, b) => velocity(b) - velocity(a))[0] ?? null;
  }, [inFeed]);

  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of inFeed) {
      if (r.language) counts.set(r.language, (counts.get(r.language) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [inFeed]);

  const showSpotlight =
    spotlight !== null && tab !== "saved" && !search.trim() && !language;

  const visible = useMemo(() => {
    let list =
      tab === "saved"
        ? repos.filter((r) => r.favorite)
        : tab === "all"
          ? inFeed
          : inFeed.filter((r) => r.categories.includes(tab));
    if (language) list = list.filter((r) => r.language === language);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) ||
          (r.description ?? "").toLowerCase().includes(q) ||
          (r.descriptionAr ?? "").includes(search.trim()) ||
          r.topics.some((t) => t.includes(q)),
      );
    }
    if (showSpotlight && spotlight) {
      list = list.filter((r) => r.id !== spotlight.id);
    }
    const sorted = [...list];
    switch (sort) {
      case "stars":
        sorted.sort((a, b) => b.stars - a.stars);
        break;
      case "velocity":
        sorted.sort((a, b) => velocity(b) - velocity(a));
        break;
      case "newest":
        sorted.sort(
          (a, b) =>
            new Date(b.createdAtGh).getTime() -
            new Date(a.createdAtGh).getTime(),
        );
        break;
      case "forks":
        sorted.sort((a, b) => b.forks - a.forks);
        break;
    }
    return sorted;
  }, [repos, inFeed, tab, language, search, sort, showSpotlight, spotlight]);

  const weekCount = inFeed.filter((r) => r.categories.includes("week")).length;
  const topVelocity = spotlight ? velocity(spotlight) : 0;

  return (
    <div dir="rtl" lang="ar" className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-3xl px-4 pb-10">
        {/* Intro + refresh */}
        <header className="pt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold leading-snug">
                ما الجديد على GitHub؟
              </h1>
              <p className="mt-1 text-sm text-[var(--dim)]">
                مشاريع جديدة خطفت أنظار المبرمجين والمصممين، مرتّبة بسرعة
                صعود نجومها.
              </p>
            </div>
            <button
              type="button"
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              aria-label="تحديث القائمة من GitHub"
              className="flex shrink-0 items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-60"
            >
              <RefreshCw
                size={16}
                className={refresh.isPending ? "animate-spin" : ""}
              />
              {refresh.isPending ? "جارٍ التحديث…" : "تحديث"}
            </button>
          </div>
          <RefreshStatusLine
            status={feed.data?.status}
            mutation={refresh}
            locale="ar"
            text={{
              refreshing: "جارٍ جلب أحدث المشاريع من GitHub…",
              updated: "آخر تحديث: {time}",
              lastUpdated: "آخر تحديث: {time}",
              failed: "تعذّر التحديث من GitHub الآن؛ تُعرض آخر بيانات محفوظة.",
              slow: "التحديث يستغرق وقتًا أطول من المعتاد…",
            }}
            className="mt-2 text-xs text-[var(--dim)]"
          />
          {notice && (
            <p role="status" className="mt-1 text-xs text-[var(--mint)]">
              {notice}
            </p>
          )}
        </header>

        {feed.isPending && (
          <div className="mt-10 space-y-3" aria-label="جارٍ التحميل">
            <p className="text-center text-sm text-[var(--dim)]">
              جارٍ جلب أحدث المشاريع من GitHub وترجمة أوصافها…
            </p>
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-[var(--radius)] bg-[var(--surface)]"
              />
            ))}
          </div>
        )}

        {feed.isError && (
          <div className="mt-10 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
            <p className="font-semibold">تعذّر تحميل القائمة</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              تحقق من الاتصال ثم حاول مرة أخرى.
            </p>
            <button
              type="button"
              onClick={() => feed.refetch()}
              className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--on-accent)]"
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {feed.data && inFeed.length === 0 && (
          <div className="mt-10 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
            <Star className="mx-auto text-[var(--gold)]" size={32} />
            <p className="mt-3 font-semibold">لا مشاريع محفوظة بعد</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              اضغط «تحديث» لجلب أحدث المشاريع الصاعدة من GitHub.
            </p>
          </div>
        )}

        {feed.data && inFeed.length > 0 && (
          <>
            {/* Stats strip */}
            <section
              aria-label="إحصاءات سريعة"
              className="mt-5 grid grid-cols-3 gap-2 text-center"
            >
              <div className="rounded-[var(--radius)] bg-[var(--surface)] px-2 py-3">
                <p className="font-mono text-xl font-bold" dir="ltr">
                  {inFeed.length}
                </p>
                <p className="text-xs text-[var(--dim)]">مشروعًا نتتبّعه</p>
              </div>
              <div className="rounded-[var(--radius)] bg-[var(--surface)] px-2 py-3">
                <p className="font-mono text-xl font-bold" dir="ltr">
                  {weekCount}
                </p>
                <p className="text-xs text-[var(--dim)]">وُلد هذا الأسبوع</p>
              </div>
              <div className="rounded-[var(--radius)] bg-[var(--surface)] px-2 py-3">
                <p className="font-mono text-xl font-bold text-[var(--mint)]" dir="ltr">
                  {compact(topVelocity)}
                </p>
                <p className="text-xs text-[var(--dim)]">أعلى نجمة / يوم هذا الأسبوع</p>
              </div>
            </section>

            {/* Spotlight */}
            {showSpotlight && spotlight && (
              <section
                aria-label="أسرع مشاريع هذا الأسبوع صعودًا"
                className="mt-4 overflow-hidden rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)]"
              >
                <div className="bg-[var(--surface-2)] px-4 py-2 text-xs font-semibold text-[var(--accent)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Flame size={14} /> الأسرع صعودًا بين مشاريع هذا الأسبوع
                  </span>
                </div>
                <div className="px-4 py-4">
                  <div className="flex items-start gap-3">
                    <Avatar repo={spotlight} size={52} />
                    <div className="min-w-0 flex-1">
                      <a
                        href={spotlight.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="block break-all text-left font-mono text-lg font-bold leading-snug hover:underline"
                      >
                        {spotlight.fullName}
                      </a>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                        {spotlight.descriptionAr ??
                          spotlight.description ??
                          "بلا وصف حتى الآن."}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
                    <div>
                      <p className="flex items-center gap-1.5 font-mono text-3xl font-bold text-[var(--gold)]" dir="ltr">
                        <Star size={24} fill="currentColor" />
                        {compact(spotlight.stars)}
                      </p>
                      <p className="text-xs text-[var(--dim)]">نجمة</p>
                    </div>
                    <div>
                      <p className="flex items-center gap-1.5 font-mono text-3xl font-bold text-[var(--mint)]" dir="ltr">
                        <TrendingUp size={24} />
                        {compact(velocity(spotlight))}
                      </p>
                      <p className="text-xs text-[var(--dim)]">
                        نجمة في اليوم منذ إنشائه {ageLabel(spotlight.createdAtGh)}
                      </p>
                    </div>
                    <div className="ms-auto flex gap-2">
                      <button
                        type="button"
                        onClick={() => toggleFav.mutate(spotlight.id)}
                        aria-label={
                          spotlight.favorite
                            ? `إزالة ${spotlight.fullName} من المحفوظة`
                            : `حفظ ${spotlight.fullName}`
                        }
                        className="flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-2 text-sm font-medium"
                      >
                        {spotlight.favorite ? (
                          <BookmarkCheck size={16} className="text-[var(--gold)]" />
                        ) : (
                          <Bookmark size={16} />
                        )}
                        {spotlight.favorite ? "محفوظ" : "احفظه"}
                      </button>
                      <a
                        href={spotlight.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`فتح ${spotlight.fullName} على GitHub`}
                        className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)]"
                      >
                        <ExternalLink size={16} />
                        على GitHub
                      </a>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Tabs */}
            <nav
              aria-label="تصنيفات المشاريع"
              className="sticky top-0 z-10 -mx-4 mt-5 bg-[var(--bg)] px-4 py-2"
            >
              <div className="flex flex-wrap gap-2">
                {TABS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    aria-pressed={tab === id}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${
                      tab === id
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--surface)] text-[var(--dim)] border border-[var(--border)]"
                    }`}
                  >
                    <Icon size={15} />
                    {label}
                    {id === "saved" && savedCount > 0 && (
                      <span className="font-mono text-xs" dir="ltr">
                        {savedCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </nav>

            {/* Search + sort */}
            <div className="mt-2 flex gap-2">
              <label className="relative flex-1">
                <Search
                  size={16}
                  className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث باسم المشروع أو موضوعه…"
                  aria-label="البحث في المشاريع"
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] py-2 pe-4 ps-9 text-sm outline-none focus:border-[var(--accent)]"
                />
              </label>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                aria-label="ترتيب المشاريع"
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              >
                <option value="velocity">الأسرع نموًا</option>
                <option value="stars">الأكثر نجومًا</option>
                <option value="newest">الأحدث</option>
                <option value="forks">الأكثر تفرّعًا</option>
              </select>
            </div>

            {/* Language filter */}
            {languages.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5" aria-label="تصفية حسب اللغة">
                {languages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() =>
                      setLanguage(language === lang ? null : lang)
                    }
                    aria-pressed={language === lang}
                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                      language === lang
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "bg-[var(--surface)] text-[var(--dim)] border border-[var(--border)]"
                    }`}
                  >
                    <span
                      aria-hidden
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: LANGUAGE_COLORS[lang] ?? "#8b8b8b",
                      }}
                    />
                    <span dir="ltr">{lang}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Ranked list */}
            {visible.length === 0 ? (
              <div className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-6 text-center">
                <p className="font-semibold">
                  {tab === "saved" && !search
                    ? "لم تحفظ أي مشروع بعد"
                    : "لا نتائج مطابقة"}
                </p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {tab === "saved" && !search
                    ? "اضغط أيقونة الحفظ بجانب أي مشروع ليظهر هنا وتجده لاحقًا."
                    : "جرّب كلمة بحث أخرى أو ألغِ تصفية اللغة."}
                </p>
              </div>
            ) : (
              <ol className="mt-4 space-y-2.5">
                {visible.map((repo, index) => (
                  <RepoRow
                    key={repo.id}
                    repo={repo}
                    rank={index + 1}
                    expanded={expanded === repo.id}
                    onToggleExpand={() =>
                      setExpanded(expanded === repo.id ? null : repo.id)
                    }
                    onToggleFav={() => toggleFav.mutate(repo.id)}
                  />
                ))}
              </ol>
            )}

            <footer className="mt-8 text-center text-xs leading-relaxed text-[var(--dim)]">
              البيانات من GitHub مباشرة وتُحدَّث يوميًا. «نجمة/يوم» محسوبة من
              عدد النجوم مقسومًا على عمر المشروع، والأوصاف العربية مترجمة
              آليًا — الوصف الأصلي يظهر عند فتح التفاصيل.
            </footer>
          </>
        )}
      </main>
    </div>
  );
}

function RepoRow({
  repo,
  rank,
  expanded,
  onToggleExpand,
  onToggleFav,
}: {
  repo: Repo;
  rank: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleFav: () => void;
}) {
  const desc = repo.descriptionAr ?? repo.description;
  return (
    <li className="rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="w-7 shrink-0 pt-1 text-center font-mono text-lg font-bold text-[var(--dim)]"
          dir="ltr"
        >
          {rank}
        </span>
        <Avatar repo={repo} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noreferrer"
              dir="ltr"
              className="min-w-0 flex-1 break-all text-left font-mono text-[15px] font-bold leading-snug hover:underline"
            >
              {repo.fullName}
            </a>
            <button
              type="button"
              onClick={onToggleFav}
              aria-label={
                repo.favorite
                  ? `إزالة ${repo.fullName} من المحفوظة`
                  : `حفظ ${repo.fullName}`
              }
              aria-pressed={repo.favorite}
              className="shrink-0 rounded-full p-1.5 text-[var(--dim)]"
            >
              {repo.favorite ? (
                <BookmarkCheck size={19} className="text-[var(--gold)]" />
              ) : (
                <Bookmark size={19} />
              )}
            </button>
          </div>
          {desc && (
            <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">
              {desc}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px]">
            <span
              className="flex items-center gap-1 font-mono font-bold text-[var(--gold)]"
              dir="ltr"
              title="النجوم"
            >
              <Star size={14} fill="currentColor" />
              {compact(repo.stars)}
            </span>
            <span
              className="flex items-center gap-1 font-mono font-semibold text-[var(--mint)]"
              dir="ltr"
              title="نجمة في اليوم منذ الإنشاء"
            >
              <TrendingUp size={14} />
              {compact(velocity(repo))}/يوم
            </span>
            <span className="flex items-center gap-1 font-mono text-[var(--dim)]" dir="ltr" title="التفرّعات">
              <GitFork size={14} />
              {compact(repo.forks)}
            </span>
            {repo.language && (
              <span className="flex items-center gap-1.5 text-[var(--dim)]">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor:
                      LANGUAGE_COLORS[repo.language] ?? "#8b8b8b",
                  }}
                />
                <span dir="ltr">{repo.language}</span>
              </span>
            )}
            <span className="text-[var(--dim)]">
              وُلد {ageLabel(repo.createdAtGh)}
            </span>
            {!repo.inFeed && (
              <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs text-[var(--dim)]">
                محفوظ من قائمة سابقة
              </span>
            )}
          </div>
          {repo.topics.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {repo.topics.slice(0, 4).map((topic) => (
                <span
                  key={topic}
                  dir="ltr"
                  className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--dim)]"
                >
                  {topic}
                </span>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            aria-label={`تفاصيل ${repo.fullName}`}
            className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[var(--accent)]"
          >
            التفاصيل
            <ChevronDown
              size={14}
              className={expanded ? "rotate-180 transition-transform" : "transition-transform"}
            />
          </button>
          {expanded && (
            <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2.5 text-sm text-[var(--dim)]">
              {repo.description && (
                <p dir="ltr" className="text-left leading-relaxed">
                  {repo.description}
                </p>
              )}
              <p>
                التصنيفات:{" "}
                {repo.categories
                  .map((c) => CATEGORY_LABELS[c] ?? c)
                  .join("، ") || "—"}
              </p>
              <p>
                آخر تحديث للكود: {ageLabel(repo.pushedAtGh)}
                {repo.license && (
                  <>
                    {" · "}الرخصة: <span dir="ltr">{repo.license}</span>
                  </>
                )}
                {" · "}قضايا مفتوحة:{" "}
                <span className="font-mono" dir="ltr">
                  {compact(repo.openIssues)}
                </span>
              </p>
              <a
                href={repo.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent)]"
              >
                <ExternalLink size={14} />
                فتح المشروع على GitHub
              </a>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
