/**
 * GitHub Fork-Readiness Analyzer.
 * Fetches public GitHub REST API metadata and computes a deterministic
 * 0-100 Fork-Readiness score across 5 axes (each 0-20), gated by a hard
 * commercial license check.
 */

export type ForkVerdict =
  | "Strong fork candidate"
  | "Viable with caveats"
  | "High fork risk"
  | "High fork risk (archived upstream)"
  | "Restricted for commercial SaaS (copyleft)"
  | "Blocked for commercial SaaS (source-available / unverified license)"
  | "Verify license before commercial fork";

export type LicenseCategory =
  | "permissive"
  | "weak_copyleft"
  | "strong_copyleft"
  | "source_available"
  | "unverified"
  | "none";

export type CommercialGate = {
  restricted: boolean;
  category: LicenseCategory;
  scoreCap: number | null;
  verdictCap: ForkVerdict | null;
  headline: string;
  reason: string;
};

export type ArchivedGate = {
  archived: boolean;
  scoreCap: number | null;
  reason: string | null;
};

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
  requestedRepo: string;
  fullName: string;
  renamedFrom: string | null;
  url: string;
  description: string | null;
  homepage: string | null;
  topics: string[];
  score: number;
  rawScore: number;
  verdict: ForkVerdict;
  rationale: string;
  commercialGate: CommercialGate;
  archivedGate: ArchivedGate;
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
    commitsLast30dCapped: boolean;
    commitsSampled: number;
    topContributor: string | null;
    topContributorSharePct: number | null;
    contributorsSampled: number;
    latestRelease: { tag: string; publishedAt: string | null } | null;
  };
  analyzedAt: string;
};

export type RepoSignalsInput = {
  requestedRepo?: string;
  repo: {
    full_name: string;
    html_url?: string;
    description?: string | null;
    homepage?: string | null;
    topics?: string[];
    stargazers_count: number;
    forks_count: number;
    open_issues_count: number;
    subscribers_count?: number;
    watchers_count?: number;
    default_branch?: string;
    archived?: boolean;
    has_issues?: boolean;
    pushed_at?: string | null;
    created_at?: string | null;
    license: { key?: string; name?: string; spdx_id?: string } | null;
  };
  languages?: Record<string, number>;
  contributors?: Array<{ login?: string; contributions?: number }>;
  commits?: Array<{
    commit?: {
      author?: { date?: string };
      committer?: { date?: string };
    };
  }>;
  releases?: Array<{
    tag_name?: string;
    published_at?: string | null;
    created_at?: string | null;
  }>;
  nowMs?: number;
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
export const REPO_CACHE_TTL_MS = 6 * 3600_000;
const ARCHIVED_SCORE_CAP = 44;
const UNAUTH_GITHUB_BUDGET_KEY = "github_unauth_budget";
const UNAUTH_GITHUB_BUDGET_WINDOW_SEC = 3600;
const DEFAULT_UNAUTH_GITHUB_BUDGET = 25;

function hasGitHubToken(): boolean {
  return Boolean(process.env.GITHUB_TOKEN?.trim());
}

function unauthGitHubBudgetLimit(): number {
  const configured = Number(process.env.GITHUB_UNAUTH_HOURLY_BUDGET);
  if (Number.isFinite(configured) && configured >= 1) {
    return Math.floor(configured);
  }
  return DEFAULT_UNAUTH_GITHUB_BUDGET;
}

/**
 * Atomic global GitHub API call budget when GITHUB_TOKEN is not configured.
 * Prevents rotating client IPs or concurrent callers from exhausting GitHub's
 * shared 60 req/hr unauthenticated IP quota.
 */
async function enforceUnauthGitHubBudget(): Promise<void> {
  if (hasGitHubToken()) return;
  const limit = unauthGitHubBudgetLimit();
  const { db } = await import("./db");
  const c = await db();
  const now = Math.floor(Date.now() / 1000);
  const res = await c.execute({
    sql: `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
          ON CONFLICT(key) DO UPDATE SET
            count = CASE WHEN ? - rate_limits.window_start > ? THEN 1 ELSE rate_limits.count + 1 END,
            window_start = CASE WHEN ? - rate_limits.window_start > ? THEN ? ELSE rate_limits.window_start END
          RETURNING count, window_start`,
    args: [
      UNAUTH_GITHUB_BUDGET_KEY,
      now,
      now,
      UNAUTH_GITHUB_BUDGET_WINDOW_SEC,
      now,
      UNAUTH_GITHUB_BUDGET_WINDOW_SEC,
      now,
    ],
  });
  const count = Number(res.rows[0]?.count ?? 1);
  if (count > limit) {
    const windowStart = Number(res.rows[0]?.window_start ?? now);
    const retryMins = Math.max(
      1,
      Math.ceil((windowStart + UNAUTH_GITHUB_BUDGET_WINDOW_SEC - now) / 60),
    );
    throw new RepoAnalyzerError(
      `Unauthenticated GitHub API budget reached (${limit} live calls/hour). Resets in ~${retryMins} min (or configure GITHUB_TOKEN for 5,000 req/hr).`,
      429,
    );
  }
}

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
  await enforceUnauthGitHubBudget();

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

function detectSourceAvailableLabel(rawSpdx: string, key: string, name: string): string | null {
  const upper = rawSpdx.toUpperCase();
  if (
    upper === "BSL" ||
    upper.startsWith("BSL-") ||
    upper === "BUSL" ||
    upper.startsWith("BUSL-") ||
    key.startsWith("bsl") ||
    key.startsWith("busl") ||
    /\bbusiness source license\b/i.test(name)
  ) {
    return rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "BUSL-1.1";
  }
  if (
    upper === "SSPL" ||
    upper.startsWith("SSPL-") ||
    key.startsWith("sspl") ||
    /\bserver side public license\b/i.test(name)
  ) {
    return rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "SSPL";
  }
  if (
    upper === "ELV2" ||
    upper.startsWith("ELASTIC") ||
    key.startsWith("elastic") ||
    /\belastic license\b/i.test(name)
  ) {
    return rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "ELv2";
  }
  if (
    upper === "SUL" ||
    upper.startsWith("SUL-") ||
    key === "sul" ||
    /\bsustainable use\b/i.test(name)
  ) {
    return rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "SUL";
  }
  if (
    /commons[\s-]?clause/i.test(rawSpdx) ||
    /commons[\s-]?clause/i.test(name) ||
    key.includes("commons-clause")
  ) {
    return "Commons Clause";
  }
  if (
    upper === "FSL" ||
    upper.startsWith("FSL-") ||
    key.startsWith("fsl") ||
    /\bfunctional source license\b/i.test(name)
  ) {
    return rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "FSL";
  }
  if (
    upper.startsWith("POLYFORM") ||
    /\bpolyform\b/i.test(name) ||
    /\bfair[\s-]?code\b/i.test(name) ||
    /\bsource[\s-]?available\b/i.test(name)
  ) {
    return rawSpdx && upper !== "NOASSERTION" ? rawSpdx : name || "Source-Available";
  }
  return null;
}

function scoreLicense(license: RepoSignalsInput["repo"]["license"]): {
  axis: RepoReadinessAxis;
  commercialGate: CommercialGate;
  spdx: string;
  name: string;
} {
  const rawSpdx = (license?.spdx_id ?? "").trim();
  const key = (license?.key ?? "").trim().toLowerCase();
  const name = (license?.name ?? "").trim();
  const upper = rawSpdx.toUpperCase();
  const nameLower = name.toLowerCase();

  // 1. Missing / null license — default copyright blocks commercial forking
  if (!license || (!rawSpdx && !name && !key)) {
    return {
      spdx: "None",
      name: "No license detected",
      commercialGate: {
        restricted: true,
        category: "none",
        scoreCap: 59,
        verdictCap: "Blocked for commercial SaaS (source-available / unverified license)",
        headline: "No open-source license detected",
        reason:
          "Default copyright applies when no LICENSE file is present. You cannot legally fork or commercialize this codebase without written permission from the copyright holders.",
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 0,
        max: 20,
        signal: "None",
        detail: "No LICENSE detected; default copyright prohibits commercial forking without explicit permission.",
      },
    };
  }

  // 2. Known source-available / proprietary-adjacent licenses (checked before NOASSERTION so name matches win)
  const sourceAvailableSignal = detectSourceAvailableLabel(rawSpdx, key, name);
  if (sourceAvailableSignal) {
    const displayName = name && nameLower !== "other" ? name : `${sourceAvailableSignal} (source-available)`;
    return {
      spdx: sourceAvailableSignal,
      name: displayName,
      commercialGate: {
        restricted: true,
        category: "source_available",
        scoreCap: 59,
        verdictCap: "Blocked for commercial SaaS (source-available / unverified license)",
        headline: `Source-available restriction (${sourceAvailableSignal})`,
        reason: `${displayName} is not an OSI-approved open-source license and restricts competing commercial SaaS offerings. You must obtain a commercial license or build clean-room.`,
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 2,
        max: 20,
        signal: sourceAvailableSignal,
        detail: `${displayName} imposes commercial or production use restrictions; hard-gated for commercial SaaS forks.`,
      },
    };
  }

  // 3. Permissive OSI licenses (full 20/20, unrestricted)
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
    key === "unlicense" ||
    key === "0bsd" ||
    key.startsWith("bsd-") ||
    /\bmit license\b/i.test(name) ||
    /\bapache license 2\.0\b/i.test(name) ||
    /\bbsd [23]-clause\b/i.test(name) ||
    /\bisc license\b/i.test(name) ||
    /\bthe unlicense\b/i.test(name)
  ) {
    const spdx = rawSpdx && upper !== "NOASSERTION" ? rawSpdx : name;
    return {
      spdx,
      name: name || spdx,
      commercialGate: {
        restricted: false,
        category: "permissive",
        scoreCap: null,
        verdictCap: null,
        headline: "Permissive commercial license",
        reason: `${spdx} allows proprietary commercial SaaS forks with attribution and notice preservation.`,
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 20,
        max: 20,
        signal: spdx,
        detail: `${spdx} permits proprietary commercial forks with attribution and notice preservation.`,
      },
    };
  }

  // 4. MPL-2.0 (permissive file-level copyleft, 17/20, no hard gate)
  if (
    upper.startsWith("MPL-2.0") ||
    key === "mpl-2.0" ||
    nameLower.includes("mozilla public license 2.0")
  ) {
    const spdx = rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "MPL-2.0";
    return {
      spdx,
      name: name || "Mozilla Public License 2.0",
      commercialGate: {
        restricted: false,
        category: "permissive",
        scoreCap: null,
        verdictCap: null,
        headline: "Permissive with file-level notice (MPL-2.0)",
        reason:
          "MPL-2.0 permits commercial SaaS forks: changes to existing MPL files remain open, while new proprietary files can stay closed-source.",
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 17,
        max: 20,
        signal: spdx,
        detail: "File-level weak copyleft: modified MPL files stay open, while new proprietary files can coexist.",
      },
    };
  }

  // 5. Weak copyleft (LGPL-*, 14/20, caution note without hard gate)
  if (
    upper.startsWith("LGPL") ||
    key.startsWith("lgpl") ||
    nameLower.includes("lesser general public license")
  ) {
    const spdx = rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "LGPL";
    return {
      spdx,
      name: name || "GNU Lesser General Public License",
      commercialGate: {
        restricted: false,
        category: "weak_copyleft",
        scoreCap: null,
        verdictCap: null,
        headline: "Caution: weak copyleft (LGPL)",
        reason:
          "Commercial products can link against LGPL code, but modifications to LGPL-licensed files must be published under LGPL.",
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 14,
        max: 20,
        signal: spdx,
        detail: "Weak copyleft caution: commercial integration is allowed, but modifications to the library itself must be shared.",
      },
    };
  }

  // 6. Strong network copyleft (AGPL-*, 4/20, hard gate cap <= 64)
  if (
    upper.startsWith("AGPL") ||
    key.startsWith("agpl") ||
    nameLower.includes("affero general public license")
  ) {
    const spdx = rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "AGPL";
    return {
      spdx,
      name: name || "GNU Affero General Public License",
      commercialGate: {
        restricted: true,
        category: "strong_copyleft",
        scoreCap: 64,
        verdictCap: "Restricted for commercial SaaS (copyleft)",
        headline: `Strong network copyleft (${spdx})`,
        reason:
          "AGPL requires hosted SaaS forks to publish full source code of modifications to network users unless you purchase a separate commercial license.",
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 4,
        max: 20,
        signal: spdx,
        detail: "Strong network copyleft: hosted SaaS forks must publish source modifications or buy a commercial license.",
      },
    };
  }

  // 7. Strong copyleft (GPL-*, 8/20, hard gate cap <= 64)
  if (
    upper.startsWith("GPL") ||
    key.startsWith("gpl") ||
    nameLower.includes("general public license")
  ) {
    const spdx = rawSpdx && upper !== "NOASSERTION" ? rawSpdx : "GPL";
    return {
      spdx,
      name: name || "GNU General Public License",
      commercialGate: {
        restricted: true,
        category: "strong_copyleft",
        scoreCap: 64,
        verdictCap: "Restricted for commercial SaaS (copyleft)",
        headline: `Strong copyleft (${spdx})`,
        reason:
          "GPL requires any distributed derivative work to remain GPL-licensed. Commercial SaaS forks require legal review around distribution boundaries and dual-licensing.",
      },
      axis: {
        key: "license",
        label: "License permissiveness",
        score: 8,
        max: 20,
        signal: spdx,
        detail: "Strong copyleft: distributed forks must remain GPL; commercial SaaS use requires legal review.",
      },
    };
  }

  // 8. NOASSERTION / OTHER / unrecognized custom license — hard gate cap <= 59
  const isNoAssertion = upper === "NOASSERTION" || upper === "OTHER" || key === "other" || !rawSpdx;
  const displaySpdx = upper === "NOASSERTION" ? "NOASSERTION" : rawSpdx || "Custom / Other";
  const displayName =
    name && nameLower !== "other" ? name : "Unverified or custom license (NOASSERTION)";
  return {
    spdx: displaySpdx,
    name: displayName,
    commercialGate: {
      restricted: true,
      category: "unverified",
      scoreCap: 59,
      verdictCap: "Verify license before commercial fork",
      headline: isNoAssertion
        ? "Unverified / non-standard license (NOASSERTION)"
        : `Unverified license (${displaySpdx})`,
      reason:
        "GitHub could not match this repository to a standard OSI-approved license (often Sustainable Use, BSL, dual-license, or custom commercial terms). Read LICENSE before building a commercial fork.",
    },
    axis: {
      key: "license",
      label: "License permissiveness",
      score: isNoAssertion ? 2 : 4,
      max: 20,
      signal: displaySpdx,
      detail: `${displayName} is custom, source-available, or unverified; inspect LICENSE directly before commercial use.`,
    },
  };
}

function scoreVelocity(
  repo: RepoSignalsInput["repo"],
  commits: GhCommit[],
  nowMs: number,
): {
  axis: RepoReadinessAxis;
  daysSinceLastPush: number | null;
  commitsLast30d: number;
  commitsLast30dCapped: boolean;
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
  const commitsLast30dCapped = commitsLast30d >= 100;

  let recencyPts = 0;
  if (daysSinceLastPush !== null) {
    if (daysSinceLastPush <= 7) recencyPts = 10;
    else if (daysSinceLastPush <= 30) recencyPts = 8;
    else if (daysSinceLastPush <= 90) recencyPts = 5;
    else if (daysSinceLastPush <= 180) recencyPts = 3;
    else if (daysSinceLastPush <= 365) recencyPts = 1;
  }

  let freqPts = 0;
  if (commitsLast30d >= 30) freqPts = 10;
  else if (commitsLast30d >= 15) freqPts = 8;
  else if (commitsLast30d >= 5) freqPts = 6;
  else if (commitsLast30d >= 1) freqPts = 4;
  else if (commitsLast90d >= 10) freqPts = 3;
  else if (commitsLast90d >= 3) freqPts = 2;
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

  const commitCountLabel = commitsLast30dCapped ? "100+" : String(commitsLast30d);
  const detail = repo.archived
    ? `Archived repository (${pushText}); no upstream bugfixes or security patches will land.`
    : commitsLast30dCapped
      ? `100+ commits landed in the past 30 days (GitHub page cap; ${pushText}).`
      : `${commitsLast30d} ${commitsLast30d === 1 ? "commit" : "commits"} landed in the past 30 days (${pushText}).`;

  return {
    daysSinceLastPush,
    commitsLast30d,
    commitsLast30dCapped,
    axis: {
      key: "velocity",
      label: "Commit velocity",
      score,
      max: 20,
      signal: repo.archived ? "Archived" : `${commitCountLabel} commits / 30d`,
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

function scoreHygiene(repo: RepoSignalsInput["repo"], releases: GhRelease[]): {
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

  const hasIssues = repo.has_issues ?? true;
  const ratio = repo.open_issues_count / Math.max(repo.stargazers_count, 20);
  if (!hasIssues) {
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
  rawScore: number,
  axes: RepoReadinessAxis[],
  archivedGate: ArchivedGate,
  commercialGate: CommercialGate,
): { verdict: ForkVerdict; rationale: string } {
  const sorted = [...axes].sort((a, b) => b.score - a.score);
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];

  const caveats: string[] = [];
  if (archivedGate.archived) caveats.push("the repository is archived");
  if (commercialGate.category === "weak_copyleft") {
    caveats.push("modifications to LGPL-licensed files must remain open-source");
  }
  const busAxis = axes.find((a) => a.key === "busFactor");
  if (busAxis && busAxis.score <= 10) {
    caveats.push("commit history is heavily concentrated in one maintainer");
  }
  const velAxis = axes.find((a) => a.key === "velocity");
  if (velAxis && velAxis.score <= 8 && !archivedGate.archived) {
    caveats.push("upstream commit velocity has slowed");
  }

  // Hard archived upstream gate: takes priority over "Strong fork candidate" / "Viable with caveats"
  if (archivedGate.archived) {
    const capNote =
      rawScore > score
        ? commercialGate.restricted
          ? ` (capped from ${rawScore}/100 by the archived upstream and commercial license gates)`
          : ` (capped from ${rawScore}/100 by the archived upstream gate)`
        : "";
    const licenseClause = commercialGate.restricted
      ? ` Commercial license gate also applies (${commercialGate.headline}): ${commercialGate.reason}`
      : "";
    return {
      verdict: "High fork risk (archived upstream)",
      rationale: `${fullName} scores ${score}/100${capNote}. Repository is archived read-only on GitHub — no upstream security patches or PR reviews will ever land, so any fork immediately becomes permanent solo maintenance.${licenseClause}`,
    };
  }

  // Hard commercial license gate: never emit "Strong fork candidate" when restricted
  if (commercialGate.restricted && commercialGate.verdictCap) {
    const capNote =
      rawScore > score ? ` (capped from ${rawScore}/100 by the commercial license gate)` : "";
    const extraRisk = caveats.length > 0 ? ` Additional technical risk: ${caveats[0]}.` : "";
    return {
      verdict: commercialGate.verdictCap,
      rationale: `${fullName} scores ${score}/100${capNote}. ${commercialGate.reason}${extraRisk}`,
    };
  }

  const verdict: ForkVerdict =
    score >= 75 ? "Strong fork candidate" : score >= 55 ? "Viable with caveats" : "High fork risk";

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

/* ---------------- Pure deterministic scorer ---------------- */

export function scoreRepoSignals(input: RepoSignalsInput): RepoReadinessReport {
  const nowMs = input.nowMs ?? Date.now();
  const repoData = input.repo;
  const fullName = repoData.full_name.trim();
  const [ownerPart, repoPart] = fullName.split("/");
  const requestedRepo = (input.requestedRepo?.trim() || fullName).replace(/^\/+|\/+$/g, "");
  const renamedFrom =
    requestedRepo.toLowerCase() !== fullName.toLowerCase() ? requestedRepo : null;

  const contributors = Array.isArray(input.contributors) ? input.contributors : [];
  const commits = Array.isArray(input.commits) ? input.commits : [];
  const releases = Array.isArray(input.releases) ? input.releases : [];
  const languagesObj =
    input.languages && typeof input.languages === "object" && !Array.isArray(input.languages)
      ? input.languages
      : {};

  const lic = scoreLicense(repoData.license);
  const vel = scoreVelocity(repoData, commits, nowMs);
  const bus = scoreBusFactor(contributors);
  const adoptionAxis = scoreAdoption(repoData.stargazers_count ?? 0, repoData.forks_count ?? 0);
  const hygiene = scoreHygiene(repoData, releases);

  const archived = Boolean(repoData.archived);
  const archivedGate: ArchivedGate = archived
    ? {
        archived: true,
        scoreCap: ARCHIVED_SCORE_CAP,
        reason:
          "Repository is archived read-only on GitHub; no upstream security patches or PR reviews will ever land.",
      }
    : {
        archived: false,
        scoreCap: null,
        reason: null,
      };

  const axes: RepoReadinessAxis[] = [lic.axis, vel.axis, bus.axis, adoptionAxis, hygiene.axis];
  const rawScore = axes.reduce((sum, a) => sum + a.score, 0);
  let score = rawScore;
  if (lic.commercialGate.scoreCap !== null) {
    score = Math.min(score, lic.commercialGate.scoreCap);
  }
  if (archivedGate.scoreCap !== null) {
    score = Math.min(score, archivedGate.scoreCap);
  }

  const { verdict, rationale } = buildVerdictAndRationale(
    fullName,
    score,
    rawScore,
    axes,
    archivedGate,
    lic.commercialGate,
  );

  return {
    owner: ownerPart || requestedRepo.split("/")[0] || "",
    repo: repoPart || requestedRepo.split("/")[1] || "",
    requestedRepo,
    fullName,
    renamedFrom,
    url: repoData.html_url || `https://github.com/${fullName}`,
    description: repoData.description ?? null,
    homepage: repoData.homepage?.trim() || null,
    topics: Array.isArray(repoData.topics) ? repoData.topics.slice(0, 8) : [],
    score,
    rawScore,
    verdict,
    rationale,
    commercialGate: lic.commercialGate,
    archivedGate,
    axes,
    languages: computeLanguages(languagesObj),
    metrics: {
      stars: repoData.stargazers_count ?? 0,
      forks: repoData.forks_count ?? 0,
      openIssues: repoData.open_issues_count ?? 0,
      watchers: repoData.subscribers_count ?? repoData.watchers_count ?? 0,
      defaultBranch: repoData.default_branch || "main",
      archived,
      licenseSpdx: lic.spdx,
      licenseName: lic.name,
      pushedAt: repoData.pushed_at ?? null,
      createdAt: repoData.created_at ?? null,
      daysSinceLastPush: vel.daysSinceLastPush,
      commitsLast30d: vel.commitsLast30d,
      commitsLast30dCapped: vel.commitsLast30dCapped,
      commitsSampled: commits.length,
      topContributor: bus.topContributor,
      topContributorSharePct: bus.topSharePct,
      contributorsSampled: bus.sampled,
      latestRelease: hygiene.latestRelease,
    },
    analyzedAt: new Date(nowMs).toISOString(),
  };
}

/* ---------------- Shared 6-hour DB cache & analyzer ---------------- */

export type AnalyzeRepoOptions = {
  force?: boolean;
  skipCache?: boolean;
};

const inFlightAnalyses = new Map<string, Promise<RepoReadinessReport>>();

function repoCacheKey(fullName: string): string {
  return `gh:${fullName.trim().toLowerCase()}`;
}

function isFreshSchemaReport(candidate: unknown): candidate is RepoReadinessReport {
  if (!candidate || typeof candidate !== "object") return false;
  const r = candidate as Partial<RepoReadinessReport>;
  return (
    typeof r.fullName === "string" &&
    typeof r.score === "number" &&
    typeof r.verdict === "string" &&
    Boolean(r.commercialGate) &&
    Boolean(r.archivedGate) &&
    Boolean(r.metrics)
  );
}

async function readRepoCache(requestedKey: string): Promise<RepoReadinessReport | null> {
  const { db } = await import("./db");
  const c = await db();
  const cached = await c.execute({
    sql: "SELECT data, checked_at FROM stack_checks WHERE host = ?",
    args: [requestedKey],
  });
  if (!cached.rows.length) return null;
  const ageMs = Date.now() - Date.parse(String(cached.rows[0].checked_at));
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs >= REPO_CACHE_TTL_MS) {
    return null;
  }
  try {
    const parsed = JSON.parse(String(cached.rows[0].data)) as unknown;
    return isFreshSchemaReport(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeRepoCache(requestedKey: string, report: RepoReadinessReport): Promise<void> {
  const { db } = await import("./db");
  const c = await db();
  const canonicalKey = repoCacheKey(report.fullName);
  const payload = JSON.stringify(report);
  await c.execute({
    sql: "INSERT OR REPLACE INTO stack_checks (host, data, checked_at) VALUES (?,?,?)",
    args: [canonicalKey, payload, report.analyzedAt],
  });
  if (requestedKey !== canonicalKey) {
    await c.execute({
      sql: "INSERT OR REPLACE INTO stack_checks (host, data, checked_at) VALUES (?,?,?)",
      args: [requestedKey, payload, report.analyzedAt],
    });
  }
}

async function fetchAndScoreGitHubRepo(owner: string, repo: string): Promise<RepoReadinessReport> {
  const requestedRepo = `${owner}/${repo}`;
  const initialBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  // Fetch primary repo first so 404 / rate limits fail fast without wasting 4 extra calls
  const repoData = await fetchGitHubJson<GhRepo>(initialBase, {
    required: true,
    fallback: null as unknown as GhRepo,
    owner,
    repo,
  });

  const canonicalFullName = repoData.full_name || requestedRepo;
  const [canonOwner, canonRepo] = canonicalFullName.split("/");
  const targetOwner = canonOwner || owner;
  const targetRepo = canonRepo || repo;
  const canonBase = `https://api.github.com/repos/${encodeURIComponent(targetOwner)}/${encodeURIComponent(targetRepo)}`;

  const nowMs = Date.now();
  const since30dMs = nowMs - 30 * 86_400_000;
  const since30dIso = new Date(since30dMs).toISOString();
  const pushedMs = repoData.pushed_at ? Date.parse(repoData.pushed_at) : NaN;
  const skipCommitsFetch =
    Boolean(repoData.archived) && Number.isFinite(pushedMs) && pushedMs < since30dMs;

  const [languagesRaw, contributorsRaw, commitsRaw, releasesRaw] = await Promise.all([
    fetchGitHubJson<Record<string, number>>(`${canonBase}/languages`, {
      required: false,
      fallback: {},
      owner: targetOwner,
      repo: targetRepo,
    }),
    fetchGitHubJson<GhContributor[]>(`${canonBase}/contributors?per_page=10`, {
      required: false,
      fallback: [],
      owner: targetOwner,
      repo: targetRepo,
    }),
    skipCommitsFetch
      ? Promise.resolve<GhCommit[]>([])
      : fetchGitHubJson<GhCommit[]>(
          `${canonBase}/commits?since=${encodeURIComponent(since30dIso)}&per_page=100`,
          {
            required: false,
            fallback: [],
            owner: targetOwner,
            repo: targetRepo,
          },
        ),
    fetchGitHubJson<GhRelease[]>(`${canonBase}/releases?per_page=5`, {
      required: false,
      fallback: [],
      owner: targetOwner,
      repo: targetRepo,
    }),
  ]);

  return scoreRepoSignals({
    requestedRepo,
    repo: {
      ...repoData,
      full_name: canonicalFullName,
    },
    languages: languagesRaw,
    contributors: contributorsRaw,
    commits: commitsRaw,
    releases: releasesRaw,
    nowMs,
  });
}

/**
 * Analyzes a GitHub repo using the shared 6-hour SQLite cache (keyed by both
 * `gh:<canonical-lower>` and `gh:<requested-lower>`) and enforces the global
 * unauthenticated GitHub API budget when GITHUB_TOKEN is not configured.
 */
export async function analyzeGitHubRepoCached(
  input: string,
  options: AnalyzeRepoOptions = {},
): Promise<{ report: RepoReadinessReport; cached: boolean }> {
  const parsed = parseGitHubRepo(input);
  if (!parsed) {
    throw new RepoAnalyzerError(
      'Enter a valid GitHub repository such as "calcom/cal.com" or "https://github.com/calcom/cal.com".',
      400,
    );
  }

  const { owner, repo } = parsed;
  const requestedKey = repoCacheKey(`${owner}/${repo}`);
  const useCache = !options.force && !options.skipCache;

  if (useCache) {
    const cachedReport = await readRepoCache(requestedKey);
    if (cachedReport) {
      return { report: cachedReport, cached: true };
    }
  }

  if (useCache) {
    const existing = inFlightAnalyses.get(requestedKey);
    if (existing) {
      const report = await existing;
      return { report, cached: true };
    }
  }

  const task = (async () => {
    const report = await fetchAndScoreGitHubRepo(owner, repo);
    if (!options.skipCache) {
      await writeRepoCache(requestedKey, report);
    }
    return report;
  })();

  if (useCache) {
    inFlightAnalyses.set(requestedKey, task);
  }

  try {
    const report = await task;
    return { report, cached: false };
  } finally {
    if (inFlightAnalyses.get(requestedKey) === task) {
      inFlightAnalyses.delete(requestedKey);
    }
  }
}

export async function analyzeGitHubRepo(
  input: string,
  options: AnalyzeRepoOptions = {},
): Promise<RepoReadinessReport> {
  const { report } = await analyzeGitHubRepoCached(input, options);
  return report;
}
