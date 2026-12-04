import assert from "node:assert/strict";
import { scoreRepoSignals, type RepoSignalsInput } from "../src/lib/repo-analyzer";

const NOW_MS = Date.parse("2026-04-15T12:00:00.000Z");

function makeRecentCommits(count: number, spanDays = 28): RepoSignalsInput["commits"] {
  const stepMs = (spanDays * 86_400_000) / Math.max(count, 1);
  return Array.from({ length: count }, (_, idx) => ({
    commit: {
      committer: {
        date: new Date(NOW_MS - Math.floor(idx * stepMs) - 3_600_000).toISOString(),
      },
    },
  }));
}

// ---------------------------------------------------------------------------
// Fixture 1: calcom/cal.diy (MIT, active 100+ commits/30d, distributed bus factor,
//            renamed from calcom/cal.com)
// ---------------------------------------------------------------------------
const calcom = scoreRepoSignals({
  requestedRepo: "calcom/cal.com",
  nowMs: NOW_MS,
  repo: {
    full_name: "calcom/cal.diy",
    html_url: "https://github.com/calcom/cal.diy",
    description: "Scheduling infrastructure for absolutely everyone.",
    homepage: "https://cal.com",
    topics: ["scheduling", "calendar", "nextjs", "typescript"],
    stargazers_count: 35_400,
    forks_count: 9_800,
    open_issues_count: 420,
    subscribers_count: 310,
    default_branch: "main",
    archived: false,
    has_issues: true,
    pushed_at: new Date(NOW_MS - 2 * 3_600_000).toISOString(),
    created_at: "2021-04-12T10:00:00.000Z",
    license: { key: "mit", name: "MIT License", spdx_id: "MIT" },
  },
  languages: { TypeScript: 24_500_000, CSS: 620_000, JavaScript: 410_000 },
  contributors: [
    { login: "hariombalhara", contributions: 2450 },
    { login: "alishaz-polymath", contributions: 1980 },
    { login: "keithwillcode", contributions: 1710 },
    { login: "emrysal", contributions: 1520 },
    { login: "zomars", contributions: 1380 },
    { login: "PeerRich", contributions: 1120 },
  ],
  commits: makeRecentCommits(100, 20),
  releases: [{ tag_name: "v5.1.12", published_at: new Date(NOW_MS - 3 * 86_400_000).toISOString() }],
});

assert.equal(calcom.verdict, "Strong fork candidate", "calcom/cal.diy should be a Strong fork candidate");
assert.ok(calcom.score >= 90, `calcom/cal.diy should score >= 90, got ${calcom.score}`);
assert.equal(calcom.commercialGate.restricted, false, "MIT repo must not be commercially restricted");
assert.equal(calcom.requestedRepo, "calcom/cal.com");
assert.equal(calcom.fullName, "calcom/cal.diy");
assert.equal(calcom.renamedFrom, "calcom/cal.com", "renamedFrom should capture calcom/cal.com redirect");
assert.equal(calcom.metrics.commitsLast30d, 100);
assert.equal(calcom.metrics.commitsLast30dCapped, true);
assert.equal(
  calcom.axes.find((a) => a.key === "velocity")?.signal,
  "100+ commits / 30d",
  "100 commits from since=<30d> should display as 100+ commits / 30d",
);

// ---------------------------------------------------------------------------
// Fixture 2: n8n-io/n8n (NOASSERTION / Sustainable Use License)
// ---------------------------------------------------------------------------
const n8nNoAssertion = scoreRepoSignals({
  requestedRepo: "n8n-io/n8n",
  nowMs: NOW_MS,
  repo: {
    full_name: "n8n-io/n8n",
    html_url: "https://github.com/n8n-io/n8n",
    description: "Fair-code workflow automation platform with native AI capabilities.",
    homepage: "https://n8n.io",
    stargazers_count: 86_000,
    forks_count: 23_500,
    open_issues_count: 680,
    default_branch: "master",
    archived: false,
    has_issues: true,
    pushed_at: new Date(NOW_MS - 3_600_000).toISOString(),
    created_at: "2019-06-22T09:00:00.000Z",
    license: { key: "other", name: "Other", spdx_id: "NOASSERTION" },
  },
  languages: { TypeScript: 41_000_000, Vue: 6_200_000 },
  contributors: [
    { login: "janober", contributions: 4200 },
    { login: "netroy", contributions: 3100 },
    { login: "ivov", contributions: 2600 },
    { login: "michael-radency", contributions: 2100 },
    { login: "mcnaveen", contributions: 1700 },
  ],
  commits: makeRecentCommits(100, 14),
  releases: [{ tag_name: "n8n@1.88.0", published_at: new Date(NOW_MS - 2 * 86_400_000).toISOString() }],
});

assert.notEqual(n8nNoAssertion.verdict, "Strong fork candidate", "n8n (NOASSERTION) must NEVER be Strong fork candidate");
assert.equal(n8nNoAssertion.verdict, "Verify license before commercial fork");
assert.equal(n8nNoAssertion.commercialGate.restricted, true, "n8n must trigger commercialGate.restricted");
assert.ok(n8nNoAssertion.score <= 59, `n8n score must be <= 59, got ${n8nNoAssertion.score}`);
assert.ok(n8nNoAssertion.rawScore > 59, "n8n raw technical signals should exceed cap to prove gating worked");
assert.equal(n8nNoAssertion.renamedFrom, null);

// Also verify explicit Sustainable Use License name detection
const n8nSul = scoreRepoSignals({
  requestedRepo: "n8n-io/n8n",
  nowMs: NOW_MS,
  repo: {
    full_name: "n8n-io/n8n",
    description: "Fair-code workflow automation platform.",
    stargazers_count: 86_000,
    forks_count: 23_500,
    open_issues_count: 680,
    archived: false,
    pushed_at: new Date(NOW_MS - 3_600_000).toISOString(),
    license: { key: "other", name: "Sustainable Use License", spdx_id: "NOASSERTION" },
  },
  contributors: [
    { login: "janober", contributions: 4200 },
    { login: "netroy", contributions: 3100 },
    { login: "ivov", contributions: 2600 },
  ],
  commits: makeRecentCommits(100, 14),
  releases: [{ tag_name: "n8n@1.88.0", published_at: new Date(NOW_MS - 2 * 86_400_000).toISOString() }],
});
assert.equal(n8nSul.commercialGate.restricted, true);
assert.equal(n8nSul.commercialGate.category, "source_available");
assert.equal(n8nSul.verdict, "Blocked for commercial SaaS (source-available / unverified license)");
assert.ok(n8nSul.score <= 59, `n8n (SUL) score must be <= 59, got ${n8nSul.score}`);

// ---------------------------------------------------------------------------
// Fixture 3: hashicorp/terraform (BUSL-1.1 / BSL-1.1)
// ---------------------------------------------------------------------------
const terraform = scoreRepoSignals({
  requestedRepo: "hashicorp/terraform",
  nowMs: NOW_MS,
  repo: {
    full_name: "hashicorp/terraform",
    html_url: "https://github.com/hashicorp/terraform",
    description: "Terraform enables you to safely and predictably create, change, and improve infrastructure.",
    homepage: "https://www.terraform.io",
    stargazers_count: 44_800,
    forks_count: 9_800,
    open_issues_count: 1_900,
    default_branch: "main",
    archived: false,
    has_issues: true,
    pushed_at: new Date(NOW_MS - 4 * 3_600_000).toISOString(),
    created_at: "2014-05-19T19:00:00.000Z",
    license: { key: "bsl-1.0", name: "Business Source License 1.1", spdx_id: "BUSL-1.1" },
  },
  languages: { Go: 38_000_000, HCL: 950_000 },
  contributors: [
    { login: "apparentlymart", contributions: 4100 },
    { login: "jbardin", contributions: 3400 },
    { login: "mitchellh", contributions: 2900 },
    { login: "alisdair", contributions: 2200 },
    { login: "crw", contributions: 1700 },
  ],
  commits: makeRecentCommits(85, 25),
  releases: [{ tag_name: "v1.11.4", published_at: new Date(NOW_MS - 5 * 86_400_000).toISOString() }],
});

assert.notEqual(terraform.verdict, "Strong fork candidate", "terraform (BUSL-1.1) must NEVER be Strong fork candidate");
assert.equal(terraform.verdict, "Blocked for commercial SaaS (source-available / unverified license)");
assert.equal(terraform.commercialGate.restricted, true, "terraform must trigger commercialGate.restricted");
assert.equal(terraform.commercialGate.category, "source_available");
assert.ok(terraform.score <= 59, `terraform score must be <= 59, got ${terraform.score}`);
assert.ok(terraform.rawScore > 59, "terraform raw score should exceed cap to prove gating worked");

// ---------------------------------------------------------------------------
// Fixture 4: AppFlowy-IO/AppFlowy (AGPL-3.0)
// ---------------------------------------------------------------------------
const appflowy = scoreRepoSignals({
  requestedRepo: "AppFlowy-IO/AppFlowy",
  nowMs: NOW_MS,
  repo: {
    full_name: "AppFlowy-IO/AppFlowy",
    html_url: "https://github.com/AppFlowy-IO/AppFlowy",
    description: "Bring projects, wikis, and teams together with AI. Open-source Notion alternative.",
    homepage: "https://appflowy.io",
    stargazers_count: 62_000,
    forks_count: 4_300,
    open_issues_count: 540,
    default_branch: "main",
    archived: false,
    has_issues: true,
    pushed_at: new Date(NOW_MS - 6 * 3_600_000).toISOString(),
    created_at: "2021-08-18T08:00:00.000Z",
    license: { key: "agpl-3.0", name: "GNU Affero General Public License v3.0", spdx_id: "AGPL-3.0" },
  },
  languages: { Dart: 14_200_000, Rust: 11_900_000 },
  contributors: [
    { login: "appflowy", contributions: 2200 },
    { login: "LucasXu0", contributions: 1850 },
    { login: "Xazin", contributions: 1400 },
    { login: "richardshiue", contributions: 1150 },
    { login: "vincentdchan", contributions: 950 },
  ],
  commits: makeRecentCommits(64, 27),
  releases: [{ tag_name: "0.8.9", published_at: new Date(NOW_MS - 6 * 86_400_000).toISOString() }],
});

assert.notEqual(appflowy.verdict, "Strong fork candidate", "AppFlowy (AGPL-3.0) must NEVER be Strong fork candidate");
assert.equal(appflowy.verdict, "Restricted for commercial SaaS (copyleft)");
assert.equal(appflowy.commercialGate.restricted, true, "AGPL-3.0 must trigger commercialGate.restricted");
assert.equal(appflowy.commercialGate.category, "strong_copyleft");
assert.ok(appflowy.score <= 64, `AppFlowy score must be <= 64, got ${appflowy.score}`);
assert.ok(appflowy.rawScore > 64, "AppFlowy raw technical score should exceed 64 to prove copyleft cap worked");

// ---------------------------------------------------------------------------
// Fixture 5: Stale single-maintainer MIT repo (0 commits in 30d, 95% bus factor,
//            no tagged releases)
// ---------------------------------------------------------------------------
const staleSingleMaintainer = scoreRepoSignals({
  requestedRepo: "solo-dev/legacy-scheduler",
  nowMs: NOW_MS,
  repo: {
    full_name: "solo-dev/legacy-scheduler",
    description: null,
    stargazers_count: 38,
    forks_count: 4,
    open_issues_count: 14,
    default_branch: "master",
    archived: false,
    has_issues: true,
    pushed_at: new Date(NOW_MS - 420 * 86_400_000).toISOString(),
    created_at: "2021-01-10T00:00:00.000Z",
    license: { key: "mit", name: "MIT License", spdx_id: "MIT" },
  },
  languages: { JavaScript: 120_000 },
  contributors: [
    { login: "solo-dev", contributions: 190 },
    { login: "driveby-pr", contributions: 10 },
  ],
  commits: [],
  releases: [],
});

assert.equal(staleSingleMaintainer.commercialGate.restricted, false, "MIT repo should not be license-blocked");
assert.equal(staleSingleMaintainer.verdict, "High fork risk", "Stale single-maintainer repo must be High fork risk");
assert.ok(
  staleSingleMaintainer.score < 50,
  `Stale single-maintainer repo should score < 50, got ${staleSingleMaintainer.score}`,
);
assert.equal(staleSingleMaintainer.metrics.commitsLast30d, 0);
assert.equal(staleSingleMaintainer.metrics.topContributorSharePct, 95);
assert.equal(staleSingleMaintainer.metrics.latestRelease, null);

// ---------------------------------------------------------------------------
// Fixture 6: kriskowal/q (MIT, archived: true, high legacy stars/forks,
//            0 commits in 30d, 1800 days since last push)
// ---------------------------------------------------------------------------
const kriskowalQ = scoreRepoSignals({
  requestedRepo: "kriskowal/q",
  nowMs: NOW_MS,
  repo: {
    full_name: "kriskowal/q",
    html_url: "https://github.com/kriskowal/q",
    description: "A promise library for JavaScript",
    homepage: null,
    stargazers_count: 15_100,
    forks_count: 1_300,
    open_issues_count: 180,
    default_branch: "v1",
    archived: true,
    has_issues: true,
    pushed_at: new Date(NOW_MS - 1800 * 86_400_000).toISOString(),
    created_at: "2010-08-24T00:00:00.000Z",
    license: { key: "mit", name: "MIT License", spdx_id: "MIT" },
  },
  languages: { JavaScript: 240_000 },
  contributors: [
    { login: "kriskowal", contributions: 620 },
    { login: "domenic", contributions: 210 },
    { login: "markm", contributions: 85 },
    { login: "ForbesLindesay", contributions: 45 },
  ],
  commits: [],
  releases: [{ tag_name: "v1.5.1", published_at: "2017-10-16T00:00:00.000Z" }],
});

assert.equal(kriskowalQ.commercialGate.restricted, false, "kriskowal/q (MIT) should not be license-blocked");
assert.equal(kriskowalQ.metrics.archived, true);
assert.equal(kriskowalQ.metrics.commitsLast30d, 0);
assert.equal(kriskowalQ.metrics.daysSinceLastPush, 1800);
assert.equal(kriskowalQ.archivedGate.archived, true);
assert.equal(kriskowalQ.archivedGate.scoreCap, 44);
assert.ok(kriskowalQ.rawScore > 44, `kriskowal/q raw score should exceed 44 to prove archived gate capped it, got ${kriskowalQ.rawScore}`);
assert.ok(kriskowalQ.score <= 44, `kriskowal/q score must be <= 44, got ${kriskowalQ.score}`);
assert.equal(
  kriskowalQ.verdict,
  "High fork risk (archived upstream)",
  `kriskowal/q must be High fork risk (archived upstream), got ${kriskowalQ.verdict}`,
);
assert.match(
  kriskowalQ.rationale,
  /permanent solo maintenance/i,
  "Archived rationale must warn about permanent solo maintenance",
);

// ---------------------------------------------------------------------------
// Additional license & dual-gate sanity checks (archived+AGPL, MPL-2.0, LGPL-3.0, null license)
// ---------------------------------------------------------------------------
const archivedAgpl = scoreRepoSignals({
  nowMs: NOW_MS,
  repo: {
    full_name: "org/archived-agpl",
    description: "Archived AGPL platform",
    stargazers_count: 18_000,
    forks_count: 2_200,
    open_issues_count: 120,
    archived: true,
    pushed_at: new Date(NOW_MS - 900 * 86_400_000).toISOString(),
    license: { key: "agpl-3.0", name: "GNU Affero General Public License v3.0", spdx_id: "AGPL-3.0" },
  },
  contributors: [
    { login: "a", contributions: 400 },
    { login: "b", contributions: 350 },
    { login: "c", contributions: 300 },
  ],
  commits: [],
  releases: [{ tag_name: "v3.0.0", published_at: "2023-01-01T00:00:00.000Z" }],
});
assert.equal(archivedAgpl.archivedGate.archived, true);
assert.equal(archivedAgpl.commercialGate.restricted, true);
assert.ok(archivedAgpl.score <= 44, `Archived+AGPL score must be <= 44, got ${archivedAgpl.score}`);
assert.equal(archivedAgpl.verdict, "High fork risk (archived upstream)");
assert.match(archivedAgpl.rationale, /archived/i);
assert.match(archivedAgpl.rationale, /commercial license gate/i);

const mplRepo = scoreRepoSignals({
  nowMs: NOW_MS,
  repo: {
    full_name: "penpot/penpot",
    description: "Design and prototyping platform.",
    stargazers_count: 37_000,
    forks_count: 1_900,
    open_issues_count: 300,
    pushed_at: new Date(NOW_MS - 86_400_000).toISOString(),
    license: { key: "mpl-2.0", name: "Mozilla Public License 2.0", spdx_id: "MPL-2.0" },
  },
  contributors: [
    { login: "a", contributions: 500 },
    { login: "b", contributions: 480 },
    { login: "c", contributions: 450 },
    { login: "d", contributions: 400 },
  ],
  commits: makeRecentCommits(45, 25),
  releases: [{ tag_name: "2.5.0", published_at: new Date(NOW_MS - 7 * 86_400_000).toISOString() }],
});
assert.equal(mplRepo.axes.find((a) => a.key === "license")?.score, 17, "MPL-2.0 should score 17/20");
assert.equal(mplRepo.commercialGate.restricted, false);
assert.equal(mplRepo.verdict, "Strong fork candidate");

const lgplRepo = scoreRepoSignals({
  nowMs: NOW_MS,
  repo: {
    full_name: "org/lgpl-lib",
    description: "LGPL library",
    stargazers_count: 2_500,
    forks_count: 300,
    open_issues_count: 40,
    pushed_at: new Date(NOW_MS - 2 * 86_400_000).toISOString(),
    license: { key: "lgpl-3.0", name: "GNU Lesser General Public License v3.0", spdx_id: "LGPL-3.0" },
  },
  contributors: [
    { login: "a", contributions: 300 },
    { login: "b", contributions: 250 },
    { login: "c", contributions: 200 },
  ],
  commits: makeRecentCommits(20, 25),
  releases: [{ tag_name: "v1.4.0", published_at: new Date(NOW_MS - 10 * 86_400_000).toISOString() }],
});
assert.equal(lgplRepo.axes.find((a) => a.key === "license")?.score, 14, "LGPL should score 14/20");
assert.equal(lgplRepo.commercialGate.restricted, false);
assert.equal(lgplRepo.commercialGate.category, "weak_copyleft");

const noLicenseRepo = scoreRepoSignals({
  nowMs: NOW_MS,
  repo: {
    full_name: "org/unlicensed-popular",
    description: "Popular repo missing a LICENSE file",
    stargazers_count: 15_000,
    forks_count: 2_000,
    open_issues_count: 50,
    pushed_at: new Date(NOW_MS - 86_400_000).toISOString(),
    license: null,
  },
  contributors: [
    { login: "a", contributions: 300 },
    { login: "b", contributions: 300 },
    { login: "c", contributions: 300 },
    { login: "d", contributions: 300 },
  ],
  commits: makeRecentCommits(50, 20),
  releases: [{ tag_name: "v2.0.0", published_at: new Date(NOW_MS - 5 * 86_400_000).toISOString() }],
});
assert.equal(noLicenseRepo.axes.find((a) => a.key === "license")?.score, 0, "Null license should score 0/20");
assert.equal(noLicenseRepo.commercialGate.restricted, true);
assert.ok(noLicenseRepo.score <= 59);
assert.notEqual(noLicenseRepo.verdict, "Strong fork candidate");

const summary = [
  calcom,
  n8nNoAssertion,
  n8nSul,
  terraform,
  appflowy,
  staleSingleMaintainer,
  kriskowalQ,
];

console.log("Fork-Readiness pinned fixture results:");
for (const r of summary) {
  const gateLabel = r.archivedGate.archived
    ? "ARCHIVED  "
    : r.commercialGate.restricted
      ? "RESTRICTED"
      : "OPEN      ";
  console.log(
    `  ✓ ${r.fullName.padEnd(28)} score=${String(r.score).padStart(2)} (raw=${String(r.rawScore).padStart(2)}) | gate=${gateLabel} | verdict=${r.verdict}${r.renamedFrom ? ` | renamedFrom=${r.renamedFrom}` : ""}`,
  );
}
console.log("✓ All 6 pinned Fork-Readiness fixtures and gate assertions passed");
