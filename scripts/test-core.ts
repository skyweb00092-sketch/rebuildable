import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TeardownSchema } from "../src/lib/schema";
import { overallScore, tierDays, lockInScore, groundingRatio } from "../src/lib/scoring";
import { diffTeardowns } from "../src/lib/diff";
import { buildAgentsMd, buildKickoffPrompt } from "../src/lib/kickoff";

const cal = TeardownSchema.parse(JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/seed/calendly.json"), "utf8")));

// 1. Scoring
assert.equal(overallScore(cal), 3, "Calendly overall difficulty should be 3");
const [cLo, cHi] = tierDays(cal, "core");
const [mLo, mHi] = tierDays(cal, "mvp");
const [pLo, pHi] = tierDays(cal, "parity");
assert.ok(cLo > 0 && cLo <= cHi && mLo <= mHi && pLo <= pHi && cHi < mHi && mHi < pHi, "Tier timelines should increase strictly");
assert.equal(lockInScore(cal), 7, "Calendly portability should be 7");
assert.equal(groundingRatio(cal), 1, "Calendly facts should be 100% grounded");

// 2. Diffing
const modified = {
  ...cal,
  dimensions: { ...cal.dimensions, frontend: { ...cal.dimensions.frontend, score: 5 } },
  verdict: { ...cal.verdict, headline: "Build a custom scheduling engine" },
};
const changes = diffTeardowns(cal, modified);
assert.ok(changes.some((c) => c.kind === "dimension" && c.text.includes("Frontend")), "Diff should detect dimension change");
assert.ok(changes.some((c) => c.kind === "verdict"), "Diff should detect verdict change");

// 3. Kickoff & AGENTS.md
const md = buildAgentsMd(cal, { tier: "core", teamSize: 2 });
assert.ok(md.includes("# AGENTS.md") && md.includes("Calendly") && md.includes("2 developers"), "AGENTS.md should include title and team size");
const prompt = buildKickoffPrompt(cal, { tier: "mvp" });
assert.ok(prompt.includes("Never copy") || prompt.includes("Do not copy"), "Kickoff prompt should include clean-room guardrail");

console.log("✓ Core scoring, diffing, and kickoff assertions passed");
