/**
 * GitHub Fork-Readiness Analyzer.
 * Fetches public GitHub REST API metadata and computes a deterministic
 * 0-100 Fork-Readiness score across 5 axes (each 0-20).
 */

export type ForkVerdict = "Strong fork candidate" | "Viable with caveats" | "High fork risk";

export type RepoAxisKey = "license" | "velocity" | "busFactor" | "adoption" | "hygiene";

export type RepoReadinessAxis = {
  key: RepoAxisKey;
  label: string;
  score: number;
  max: 20;
  signal: string;
  detail: string;
};

export type RepoLanguageShare = {
  name: string;
  bytes: number;
  pct: number;
};

export type RepoReadinessReport = {
  owner: string;
  repo: string;
  fullName: string;
  url: string;
  description: string | null;
  homepage: string | null;
  topics: string[];
  score: number;
  verdict: ForkVerdict;
  rationale: string;
  axes: RepoReadinessAxis[];
  languages: RepoLanguageShare[];
  metrics: {
    stars: number;
    forks: number;
    openIssues: number;
    watchers: number;
    defaultBranch: string;
    archived: boolean;
    licenseSpdx: string;
    licenseName: string;
    pushedAt: string | null;
    createdAt: string | null;
    daysSinceLastPush: number | null;
    commitsLast30d: number;
    commitsSampled: number;
    topContributor: string | null;
    topContributorSharePct: number | null;
    contributorsSampled: number;
    latestRelease: { tag: string; publishedAt: string | null } | null;
  };
  analyzedAt: string;
};

export class RepoAnalyzerError extends Error {
  status: number;
  constructor(message: string, status = 422) {
    super(message);
    this.name = "RepoAnalyzerError";
    this.status = status;
  }
}

const RESERVED_OWNERS = new Set([
  "about", "account", "collections", "contact", "enterprise", "events", "explore",
  "features", "issues", "login", "logout", "marketplace", "new", "notifications",
  "organizations", "orgs", "pricing", "pulls", "search", "security", "settings",
  "signup", "sponsors", "team", "topics", "trending", "watching",
]);

const VALID_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/**
 * Accepts:
 *  - owner/repo
 *  - github.com/owner/repo
 *  - https://github.com/owner/repo/...
 *  - https://www.github.com/owner/repo.git
 */
export function parseGitHubRepo(input: string): { owner: string; repo: string } | null {
  const raw = input.trim();
  if (!raw) return null;

  let owner = "";
  let repo = "";

  if (/^https?:\/\//i.test(raw) || /^(www\.)?github\.com\//i.test(raw)) {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let url: URL;
    try {
      url = new URL(withProto);
    } catch {
      return null;
    }
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (host !== "github.com") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    owner = parts[0];
    repo = parts[1];
  } else {
    // Expect bare owner/repo (no extra host prefix)
    if (raw.includes("://") || raw.includes(" ")) return null;
    const cleaned = raw.replace(/^\/+|\/+$/g, "").split(/[?#]/)[0];
    const parts = cleaned.split("/").filter(Boolean);
    if (parts.length !== 2) return null;
    owner = parts[0];
    repo = parts[1];
  }

  repo = repo.replace(/\.git$/i, "");
  if (!owner || !repo) return null;
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (!VALID_SEGMENT.test(owner) || !VALID_SEGMENT.test(repo)) return null;
  if (owner === "." || owner === ".." || repo === "." || repo === "..") return null;

  return { owner, repo };
}

/* ---------------- GitHub API types & fetch helper ---------------- */

type GhRepo = {
  full_name: string;
  html_url: string;
  description: string | null;
  homepage: string | null;
  topics?: string[];
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  subscribers_count?: number;
  watchers_count?: number;
  default_branch: string;
  archived: boolean;
  has_issues: boolean;
  pushed_at: string | null;
  created_at: string | null;
  license: { key?: string; name?: string; spdx_id?: string } | null;
};

type GhContributor = {
  login?: string;
  contributions?: number;
};

type GhCommit = {
  commit?: {
    author?: { date?: string };
    committer?: { date?: string };
  };
};

type GhRelease = {
  tag_name?: string;
  published_at?: string | null;
  created_at?: string | null;
};

const FETCH_TIMEOUT_MS = 8000;

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Rebuildable-ForkReadiness/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function formatRateLimitMessage(res: Response): string {
  const reset = Number(res.headers.get("x-ratelimit-reset") ?? "0");
  if (reset > 0) {
    const mins = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60_000));
    return `GitHub API rate limit reached. Resets in ~${mins} min (or configure GITHUB_TOKEN for 5,000 req/hr).`;
  }
  return "GitHub API rate limit reached. Try again shortly or configure GITHUB_TOKEN.";
}

async function fetchGitHubJson<T>(
  url: string,
  options: { required: boolean; fallback: T; owner: string; repo: string },
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: githubHeaders(),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      if (options.required) {
        throw new RepoAnalyzerError("GitHub API timed out after 8 seconds. Try again shortly.", 504);
      }
      return options.fallback;
    }
    if (options.required) {
      throw new RepoAnalyzerError("Could not reach GitHub API. Check network connectivity and try again.", 502);
    }
    return options.fallback;
  }

  if (res.status === 404) {
    if (options.required) {
      throw new RepoAnalyzerError(
        `Repository "${options.owner}/${options.repo}" was not found on GitHub (or is private).`,
        404,
      );
    }
    return options.fallback;
  }

  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    const bodyText = await res.text().catch(() => "");
    if (res.status === 429 || remaining === "0" || /rate limit/i.test(bodyText)) {
      throw new RepoAnalyzerError(formatRateLimitMessage(res), 429);
    }
    if (options.required) {
      throw new RepoAnalyzerError(`GitHub denied access to "${options.owner}/${options.repo}" (HTTP ${res.status}).`, res.status);
    }
    return options.fallback;
  }

  // 204 (no content, e.g. empty contributors) or 409 (empty git repo commits)
  if (res.status === 204 || res.status === 409) {
    return options.fallback;
  }

  if (!res.ok) {
    if (options.required) {
      throw new RepoAnalyzerError(`GitHub API returned HTTP ${res.status} for "${options.owner}/${options.repo}".`, 502);
    }
    return options.fallback;
  }

  try {
    return (await res.json()) as T;
  } catch {
    return options.fallback;
  }
}

/* ---------------- Deterministic 5-axis scoring ---------------- */

function scoreLicense(license: GhRepo["license"]): {
  axis: RepoReadinessAxis;
  spdx: string;
  name: string;
} {
  const rawSpdx = (license?.spdx_id ?? "").trim();
  const key = (license?.key ?? "").trim().toLowerCase();
  const name = (license?.name ?? "").trim();
  const upper = rawSpdx.toUpperCase();

  if (!license || (!rawSpdx && !name)) {
    return {
      spdx: "None",
      name: "No license detected",
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 4,
        max: 20,
        signal: "None",
        detail: "No LICENSE detected; default copyright prohibits commercial forking without explicit permission.",
      },
    };
  }

  if (
    upper === "MIT" ||
    upper === "APACHE-2.0" ||
    upper === "ISC" ||
    upper === "0BSD" ||
    upper === "UNLICENSE" ||
    upper === "CC0-1.0" ||
    upper === "ZLIB" ||
    upper === "WTFPL" ||
    upper.startsWith("BSD-") ||
    key === "mit" ||
    key === "apache-2.0" ||
    key === "isc" ||
    key.startsWith("bsd-")
  ) {
    return {
      spdx: rawSpdx || name,
      name: name || rawSpdx,
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 20,
        max: 20,
        signal: rawSpdx || name,
        detail: `${rawSpdx || name} permits proprietary commercial forks with attribution and notice preservation.`,
      },
    };
  }

  if (upper.startsWith("MPL-2.0") || key === "mpl-2.0") {
    return {
      spdx: rawSpdx || "MPL-2.0",
      name: name || "Mozilla Public License 2.0",
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 15,
        max: 20,
        signal: rawSpdx || "MPL-2.0",
        detail: "File-level weak copyleft: modified MPL files stay open, new proprietary files can coexist.",
      },
    };
  }

  if (upper.startsWith("LGPL") || key.startsWith("lgpl")) {
    return {
      spdx: rawSpdx || name,
      name: name || rawSpdx,
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 12,
        max: 20,
        signal: rawSpdx || name,
        detail: "Library copyleft: commercial integration is allowed, but modifications to the library itself must be shared.",
      },
    };
  }

  if (upper.startsWith("AGPL") || key.startsWith("agpl")) {
    return {
      spdx: rawSpdx || "AGPL",
      name: name || "GNU Affero General Public License",
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 8,
        max: 20,
        signal: rawSpdx || "AGPL",
        detail: "Strong network copyleft: hosted SaaS forks must publish source modifications or buy a commercial license.",
      },
    };
  }

  if (upper.startsWith("GPL") || key.startsWith("gpl")) {
    return {
      spdx: rawSpdx || "GPL",
      name: name || "GNU General Public License",
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 8,
        max: 20,
        signal: rawSpdx || "GPL",
        detail: "Strong copyleft: distributed forks must remain GPL; internal/SaaS use still requires careful legal review.",
      },
    };
  }

  // BSL, BUSL, SSPL, Elastic, NOASSERTION / Custom
  const displaySpdx = rawSpdx === "NOASSERTION" || !rawSpdx ? "Custom / Other" : rawSpdx;
  return {
    spdx: displaySpdx,
    name: name || "Custom or source-available license",
    axis: {
      key: "license",
      label: "License permissiveness",
      score: 4,
      max: 20,
      signal: displaySpdx,
      detail: `${name || displaySpdx} is custom or source-available (e.g. BSL/SSPL/commercial clauses); verify commercial fork rights.`,
    },
  };
}

function scoreVelocity(
  repo: GhRepo,
  commits: GhCommit[],
  nowMs: number,
): {
  axis: RepoReadinessAxis;
  daysSinceLastPush: number | null;
  commitsLast30d: number;
} {
  const commitDates = commits
    .map((c) => c.commit?.committer?.date ?? c.commit?.author?.date ?? null)
    .filter((d): d is string => Boolean(d))
    .map((d) => Date.parse(d))
    .filter((ms) => Number.isFinite(ms));

  const latestPushMs = repo.pushed_at ? Date.parse(repo.pushed_at) : NaN;
  const referenceMs = Number.isFinite(latestPushMs)
    ? latestPushMs
    : commitDates.length
      ? Math.max(...commitDates)
      : NaN;

  const daysSinceLastPush = Number.isFinite(referenceMs)
    ? Math.max(0, Math.floor((nowMs - referenceMs) / 86_400_000))
    : null;

  const commitsLast30d = commitDates.filter((ms) => nowMs - ms <= 30 * 86_400_000).length;
  const commitsLast90d = commitDates.filter((ms) => nowMs - ms <= 90 * 86_400_000).length;

  let recencyPts = 0;
  if (daysSinceLastPush !== null) {
    if (daysSinceLastPush <= 7) recencyPts = 10;
    else if (daysSinceLastPush <= 30) recencyPts = 8;
    else if (daysSinceLastPush <= 90) recencyPts = 5;
    else if (daysSinceLastPush <= 180) recencyPts = 3;
    else if (daysSinceLastPush <= 365) recencyPts = 1;
  }

  let freqPts = 0;
  if (commitsLast30d >= 20) freqPts = 10;
  else if (commitsLast30d >= 10) freqPts = 8;
  else if (commitsLast30d >= 4) freqPts = 6;
  else if (commitsLast90d >= 10) freqPts = 5;
  else if (commitsLast90d >= 3) freqPts = 3;
  else if (commitDates.length > 0) freqPts = 1;

  let score = Math.min(20, recencyPts + freqPts);
  if (repo.archived) score = Math.min(score, 4);

  const pushText =
    daysSinceLastPush === null
      ? "unknown last push"
      : daysSinceLastPush === 0
        ? "pushed today"
        : daysSinceLastPush === 1
          ? "pushed 1d ago"
          : `pushed ${daysSinceLastPush}d ago`;

  const detail = repo.archived
    ? `Archived repository (${pushText}); no upstream bugfixes or security patches will land.`
    : `${commitsLast30d} of last ${commits.length} commits landed in the past 30 days (${pushText}).`;

  return {
    daysSinceLastPush,
    commitsLast30d,
    axis: {
      key: "velocity",
      label: "Commit velocity",
      score,
      max: 20,
      signal: repo.archived ? "Archived" : `${commitsLast30d} commits / 30d`,
      detail,
    },
  };
}

function scoreBusFactor(contributors: GhContributor[]): {
  axis: RepoReadinessAxis;
  topContributor: string | null;
  topSharePct: number | null;
  sampled: number;
} {
  const valid = contributors
    .filter((c) => typeof c.contributions === "number" && c.contributions > 0)
    .sort((a, b) => (b.contributions ?? 0) - (a.contributions ?? 0));

  if (valid.length === 0) {
    return {
      topContributor: null,
      topSharePct: null,
      sampled: 0,
      axis: {
        key: "busFactor",
        label: "Bus factor",
        score: 8,
        max: 20,
        signal: "Unavailable",
        detail: "Contributor commit distribution was unavailable from the GitHub API.",
      },
    };
  }

  const totalTop10 = valid.reduce((sum, c) => sum + (c.contributions ?? 0), 0);
  const top = valid[0];
  const topShare = totalTop10 > 0 ? ((top.contributions ?? 0) / totalTop10) * 100 : 100;
  const topSharePct = Math.round(topShare * 10) / 10;

  let score = 5;
  if (topShare < 35) score = 20;
  else if (topShare < 55) score = 15;
  else if (topShare < 75) score = 10;
  else score = 5;

  const login = top.login ?? "top author";
  const detail =
    score >= 15
      ? `Distributed ownership: ${login} holds ${topSharePct}% of top-${valid.length} contributor commits.`
      : `Concentrated authorship: ${login} holds ${topSharePct}% of top-${valid.length} contributor commits; tribal knowledge risk.`;

  return {
    topContributor: top.login ?? null,
    topSharePct,
    sampled: valid.length,
    axis: {
      key: "busFactor",
      label: "Bus factor",
      score,
      max: 20,
      signal: `${topSharePct}% top share`,
      detail,
    },
  };
}

function scoreAdoption(stars: number, forks: number): RepoReadinessAxis {
  const starPts = stars > 0 ? Math.min(12, Math.round((Math.log10(stars + 1) / 4.5) * 12)) : 0;
  const forkPts = forks > 0 ? Math.min(8, Math.round((Math.log10(forks + 1) / 3.7) * 8)) : 0;
  const score = Math.min(20, starPts + forkPts);

  return {
    key: "adoption",
    label: "Community adoption",
    score,
    max: 20,
    signal: `${fmtCompact(stars)} stars · ${fmtCompact(forks)} forks`,
    detail:
      score >= 15
        ? "Battle-tested ecosystem with wide production usage, third-party fixes, and community issues."
        : score >= 9
          ? "Moderate developer adoption; expect some rough edges in docs and edge-case fixes."
          : "Small community footprint; expect to shoulder most bugfixes and upgrades yourself.",
  };
}

function scoreHygiene(repo: GhRepo, releases: GhRelease[]): {
  axis: RepoReadinessAxis;
  latestRelease: { tag: string; publishedAt: string | null } | null;
} {
  let score = 0;
  const checks: string[] = [];

  if (!repo.archived) {
    score += 6;
  } else {
    checks.push("archived");
  }

  if (repo.description?.trim()) {
    score += 2;
  } else {
    checks.push("no description");
  }

  const spdx = repo.license?.spdx_id?.trim() ?? "";
  if (spdx && spdx !== "NOASSERTION") {
    score += 3;
  } else if (repo.license) {
    score += 1;
    checks.push("non-standard license");
  } else {
    checks.push("no license");
  }

  const firstRelease = releases[0];
  const latestRelease = firstRelease?.tag_name
    ? {
        tag: firstRelease.tag_name,
        publishedAt: firstRelease.published_at ?? firstRelease.created_at ?? null,
      }
    : null;

  if (latestRelease) {
    score += 4;
  } else {
    checks.push("no tagged releases");
  }

  const ratio = repo.open_issues_count / Math.max(repo.stargazers_count, 20);
  if (!repo.has_issues) {
    score += 2;
    checks.push("issues disabled");
  } else if (ratio <= 0.03) {
    score += 5;
  } else if (ratio <= 0.08) {
    score += 4;
  } else if (ratio <= 0.15) {
    score += 2;
    checks.push("elevated issue ratio");
  } else {
    score += 1;
    checks.push("heavy issue backlog");
  }

  score = Math.min(20, score);

  const ratioPct = Math.round(ratio * 1000) / 10;
  const detail =
    checks.length === 0
      ? `Active, documented, licensed, with release ${latestRelease?.tag} and a ${ratioPct}% open-issues/stars ratio.`
      : `${latestRelease ? `Latest release ${latestRelease.tag}; ` : ""}${ratioPct}% open-issues/stars ratio. Flags: ${checks.join(", ")}.`;

  return {
    latestRelease,
    axis: {
      key: "hygiene",
      label: "Maintenance hygiene",
      score,
      max: 20,
      signal: latestRelease ? latestRelease.tag : repo.archived ? "Archived" : "No releases",
      detail,
    },
  };
}

function computeLanguages(raw: Record<string, number>): RepoLanguageShare[] {
  const entries = Object.entries(raw)
    .filter(([, bytes]) => typeof bytes === "number" && bytes > 0)
    .sort((a, b) => b[1] - a[1]);

  const total = entries.reduce((sum, [, b]) => sum + b, 0);
  if (total === 0) return [];

  const top = entries.slice(0, 6);
  const restBytes = entries.slice(6).reduce((sum, [, b]) => sum + b, 0);

  const shares: RepoLanguageShare[] = top.map(([name, bytes]) => ({
    name,
    bytes,
    pct: Math.round((bytes / total) * 1000) / 10,
  }));

  if (restBytes > 0) {
    shares.push({
      name: "Other",
      bytes: restBytes,
      pct: Math.round((restBytes / total) * 1000) / 10,
    });
  }

  return shares;
}

function buildVerdictAndRationale(
  fullName: string,
  score: number,
  axes: RepoReadinessAxis[],
  archived: boolean,
  licenseSpdx: string,
): { verdict: ForkVerdict; rationale: string } {
  const verdict: ForkVerdict =
    score >= 75 ? "Strong fork candidate" : score >= 55 ? "Viable with caveats" : "High fork risk";

  const sorted = [...axes].sort((a, b) => b.score - a.score);
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];

  const caveats: string[] = [];
  if (archived) caveats.push("the repository is archived");
  const licenseAxis = axes.find((a) => a.key === "license");
  if (licenseAxis && licenseAxis.score <= 8) {
    caveats.push(`its ${licenseSpdx} license restricts closed-source SaaS forks`);
  }
  const busAxis = axes.find((a) => a.key === "busFactor");
  if (busAxis && busAxis.score <= 10) {
    caveats.push("commit history is heavily concentrated in one maintainer");
  }
  const velAxis = axes.find((a) => a.key === "velocity");
  if (velAxis && velAxis.score <= 8 && !archived) {
    caveats.push("upstream commit velocity has slowed");
  }

  if (verdict === "Strong fork candidate") {
    const caveatClause =
      caveats.length > 0
        ? ` Main caveat: ${caveats[0]}.`
        : ` Lowest axis is ${weakest.label.toLowerCase()} (${weakest.score}/20), which is manageable for a small team.`;
    return {
      verdict,
      rationale: `${fullName} scores ${score}/100, led by ${strongest.label.toLowerCase()} (${strongest.score}/20).${caveatClause}`,
    };
  }

  if (verdict === "Viable with caveats") {
    const caveatClause =
      caveats.length > 0
        ? `Plan around the primary risks: ${caveats.slice(0, 2).join(" and ")}.`
        : `Weakest area is ${weakest.label.toLowerCase()} (${weakest.score}/20), so budget extra engineering time for maintenance.`;
    return {
      verdict,
      rationale: `${fullName} scores ${score}/100 with solid ${strongest.label.toLowerCase()} (${strongest.score}/20). ${caveatClause}`,
    };
  }

  const riskSummary =
    caveats.length > 0
      ? caveats.slice(0, 2).join(" and ")
      : `weak ${weakest.label.toLowerCase()} (${weakest.score}/20)`;
  return {
    verdict,
    rationale: `${fullName} scores ${score}/100 and carries meaningful fork overhead because ${riskSummary}. Consider building a clean-room core or evaluating an alternative base.`,
  };
}

function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/* ---------------- Main analyzer ---------------- */

export async function analyzeGitHubRepo(input: string): Promise<RepoReadinessReport> {
  const parsed = parseGitHubRepo(input);
  if (!parsed) {
    throw new RepoAnalyzerError(
      'Enter a valid GitHub repository such as "calcom/cal.com" or "https://github.com/calcom/cal.com".',
      400,
    );
  }

  const { owner, repo } = parsed;
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  // Fetch primary repo first so 404 / rate limits fail fast without wasting 4 extra calls
  const repoData = await fetchGitHubJson<GhRepo>(base, {
    required: true,
    fallback: null as unknown as GhRepo,
    owner,
    repo,
  });

  const [languagesRaw, contributorsRaw, commitsRaw, releasesRaw] = await Promise.all([
    fetchGitHubJson<Record<string, number>>(`${base}/languages`, {
      required: false,
      fallback: {},
      owner,
      repo,
    }),
    fetchGitHubJson<GhContributor[]>(`${base}/contributors?per_page=10`, {
      required: false,
      fallback: [],
      owner,
      repo,
    }),
    fetchGitHubJson<GhCommit[]>(`${base}/commits?per_page=30`, {
      required: false,
      fallback: [],
      owner,
      repo,
    }),
    fetchGitHubJson<GhRelease[]>(`${base}/releases?per_page=5`, {
      required: false,
      fallback: [],
      owner,
      repo,
    }),
  ]);

  const nowMs = Date.now();
  const contributors = Array.isArray(contributorsRaw) ? contributorsRaw : [];
  const commits = Array.isArray(commitsRaw) ? commitsRaw : [];
  const releases = Array.isArray(releasesRaw) ? releasesRaw : [];
  const languagesObj = languagesRaw && typeof languagesRaw === "object" && !Array.isArray(languagesRaw) ? languagesRaw : {};

  const lic = scoreLicense(repoData.license);
  const vel = scoreVelocity(repoData, commits, nowMs);
  const bus = scoreBusFactor(contributors);
  const adoptionAxis = scoreAdoption(repoData.stargazers_count ?? 0, repoData.forks_count ?? 0);
  const hygiene = scoreHygiene(repoData, releases);

  const axes: RepoReadinessAxis[] = [lic.axis, vel.axis, bus.axis, adoptionAxis, hygiene.axis];
  const score = axes.reduce((sum, a) => sum + a.score, 0);
  const fullName = repoData.full_name || `${owner}/${repo}`;
  const { verdict, rationale } = buildVerdictAndRationale(
    fullName,
    score,
    axes,
    Boolean(repoData.archived),
    lic.spdx,
  );

  return {
    owner: fullName.split("/")[0] || owner,
    repo: fullName.split("/")[1] || repo,
    fullName,
    url: repoData.html_url || `https://github.com/${owner}/${repo}`,
    description: repoData.description ?? null,
    homepage: repoData.homepage?.trim() || null,
    topics: Array.isArray(repoData.topics) ? repoData.topics.slice(0, 8) : [],
    score,
    verdict,
    rationale,
    axes,
    languages: computeLanguages(languagesObj),
    metrics: {
      stars: repoData.stargazers_count ?? 0,
      forks: repoData.forks_count ?? 0,
      openIssues: repoData.open_issues_count ?? 0,
      watchers: repoData.subscribers_count ?? repoData.watchers_count ?? 0,
      defaultBranch: repoData.default_branch || "main",
      archived: Boolean(repoData.archived),
      licenseSpdx: lic.spdx,
      licenseName: lic.name,
      pushedAt: repoData.pushed_at ?? null,
      createdAt: repoData.created_at ?? null,
      daysSinceLastPush: vel.daysSinceLastPush,
      commitsLast30d: vel.commitsLast30d,
      commitsSampled: commits.length,
      topContributor: bus.topContributor,
      topContributorSharePct: bus.topSharePct,
      contributorsSampled: bus.sampled,
      latestRelease: hygiene.latestRelease,
    },
    analyzedAt: new Date(nowMs).toISOString(),
  };
}
