"use client";

import { useMemo, useState } from "react";
import type { Teardown } from "@/lib/schema";
import { componentsUpTo, fmtRange, type Tier } from "@/lib/scoring";

const AI_MODES = [
  { id: "agent", label: "AI-agent first", mult: 1.0, note: "Baseline: 1 dev directing Claude Code / Cursor / Antigravity" },
  { id: "assisted", label: "Copilot-assisted", mult: 1.45, note: "Autocomplete + chat, mostly manual implementation" },
  { id: "manual", label: "Traditional (no AI)", mult: 2.1, note: "Manual coding and test authoring" },
] as const;

export function EstimateCalculator({
  teardown,
  calibrationRatio = null,
  calibrationCount = 0,
}: {
  teardown: Teardown;
  calibrationRatio?: number | null;
  calibrationCount?: number;
}) {
  const [tier, setTier] = useState<Tier>("mvp");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(componentsUpTo(teardown, "mvp").map((c) => c.id)));
  const [teamSize, setTeamSize] = useState<number>(1);
  const [aiMode, setAiMode] = useState<(typeof AI_MODES)[number]["id"]>("agent");
  const [dayRate, setDayRate] = useState<number>(800);
  const [useCalibration, setUseCalibration] = useState<boolean>(Boolean(calibrationRatio));
  const [copied, setCopied] = useState(false);

  const applyTier = (next: Tier) => {
    setTier(next);
    setSelected(new Set(componentsUpTo(teardown, next).map((c) => c.id)));
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const calc = useMemo(() => {
    const picked = teardown.components.filter((c) => selected.has(c.id));
    const baseLo = picked.reduce((a, c) => a + c.days[0], teardown.foundationDays[0]);
    const baseHi = picked.reduce((a, c) => a + c.days[1], teardown.foundationDays[1]);
    const aiMult = AI_MODES.find((m) => m.id === aiMode)?.mult ?? 1;
    const calMult = useCalibration && calibrationRatio ? calibrationRatio : 1;

    // Brooks's Law: each extra developer adds coordination overhead (effective parallelism = team^0.74)
    const effectiveParallel = Math.pow(teamSize, 0.74);
    const personLo = Math.round(baseLo * aiMult * calMult * (1 + (teamSize - 1) * 0.12));
    const personHi = Math.round(baseHi * aiMult * calMult * (1 + (teamSize - 1) * 0.12));
    const calLo = Math.max(1, Math.round((baseLo * aiMult * calMult) / effectiveParallel));
    const calHi = Math.max(calLo, Math.round((baseHi * aiMult * calMult) / effectiveParallel));

    const costLo = personLo * dayRate;
    const costHi = personHi * dayRate;
    const highRiskCount = picked.filter((c) => c.risk === "high").length;

    return { picked, personDays: [personLo, personHi] as [number, number], calendarDays: [calLo, calHi] as [number, number], cost: [costLo, costHi] as [number, number], highRiskCount };
  }, [teardown, selected, teamSize, aiMode, dayRate, useCalibration, calibrationRatio]);

  const agentsUrl = `/api/v1/teardowns/${teardown.slug}/agents-md?tier=${tier}&team=${teamSize}&components=${encodeURIComponent([...selected].join(","))}`;

  const copyShare = async () => {
    const url = `${window.location.origin}/tools/estimate?app=${teardown.slug}&tier=${tier}&team=${teamSize}&ai=${aiMode}&rate=${dayRate}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const fmtMoney = (n: number) => `$${n.toLocaleString("en-US")}`;

  return (
    <div className="card raised" style={{ padding: 24 }}>
      <div className="row between" style={{ marginBottom: 18 }}>
        <div>
          <div className="kicker accent">Interactive estimate calculator</div>
          <h3 className="h2" style={{ marginTop: 4 }}>Model your {teardown.name} build</h3>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {(["core", "mvp", "parity"] as Tier[]).map((t) => (
            <button key={t} type="button" className="chip" aria-pressed={tier === t} onClick={() => applyTier(t)}>
              {t === "core" ? "Core" : t === "mvp" ? "Full MVP" : "Near-parity"}
            </button>
          ))}
        </div>
      </div>

      {/* Headline numbers */}
      <div className="grid c3" style={{ marginBottom: 22 }}>
        <div className="card tint" style={{ padding: 16 }}>
          <div className="kicker">Calendar time</div>
          <div className="num" style={{ fontSize: "1.65rem", fontWeight: 650, color: "var(--ink)", marginTop: 4 }}>
            {fmtRange(calc.calendarDays)}
          </div>
          <div className="tiny muted">~{Math.ceil(calc.calendarDays[0] / 5)}–{Math.ceil(calc.calendarDays[1] / 5)} work weeks ({teamSize} dev{teamSize > 1 ? "s" : ""})</div>
        </div>
        <div className="card tint" style={{ padding: 16 }}>
          <div className="kicker">Total effort</div>
          <div className="num" style={{ fontSize: "1.65rem", fontWeight: 650, color: "var(--ink)", marginTop: 4 }}>
            {fmtRange(calc.personDays, "person-days")}
          </div>
          <div className="tiny muted">Includes {fmtRange(teardown.foundationDays)} foundation · {calc.highRiskCount} high-risk module{calc.highRiskCount === 1 ? "" : "s"}</div>
        </div>
        <div className="card tint" style={{ padding: 16 }}>
          <div className="kicker">Estimated eng cost</div>
          <div className="num" style={{ fontSize: "1.65rem", fontWeight: 650, color: "var(--accent-ink)", marginTop: 4 }}>
            {fmtMoney(calc.cost[0])}–{fmtMoney(calc.cost[1])}
          </div>
          <div className="tiny muted">At {fmtMoney(dayRate)}/dev-day (excludes infra &amp; marketing)</div>
        </div>
      </div>

      {/* Controls */}
      <div className="grid c3" style={{ marginBottom: 22 }}>
        <div className="field">
          <label className="label" htmlFor={`team-${teardown.slug}`}>
            Team size: <span className="num">{teamSize} developer{teamSize > 1 ? "s" : ""}</span>
          </label>
          <input id={`team-${teardown.slug}`} type="range" min={1} max={8} value={teamSize} onChange={(e) => setTeamSize(Number(e.target.value))} />
          <span className="tiny muted">Models coordination overhead (Brooks&apos;s Law).</span>
        </div>

        <div className="field">
          <label className="label" htmlFor={`ai-${teardown.slug}`}>Workflow</label>
          <select id={`ai-${teardown.slug}`} className="select" value={aiMode} onChange={(e) => setAiMode(e.target.value as (typeof AI_MODES)[number]["id"])}>
            {AI_MODES.map((m) => (
              <option key={m.id} value={m.id}>{m.label} ({m.mult}×)</option>
            ))}
          </select>
          <span className="tiny muted">{AI_MODES.find((m) => m.id === aiMode)?.note}</span>
        </div>

        <div className="field">
          <label className="label" htmlFor={`rate-${teardown.slug}`}>
            Blended day rate: <span className="num">{fmtMoney(dayRate)}/day</span>
          </label>
          <input id={`rate-${teardown.slug}`} type="range" min={200} max={2000} step={50} value={dayRate} onChange={(e) => setDayRate(Number(e.target.value))} />
          <span className="tiny muted">Set to your loaded contractor or salary day cost.</span>
        </div>
      </div>

      {calibrationRatio && (
        <div className="callout accent row between" style={{ marginBottom: 18 }}>
          <span className="small">
            <strong>Community calibration:</strong> {calibrationCount} real build log{calibrationCount > 1 ? "s" : ""} averaged <span className="num">{calibrationRatio}×</span> our baseline estimate.
          </span>
          <label className="row small" style={{ gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={useCalibration} onChange={(e) => setUseCalibration(e.target.checked)} />
            Apply calibration
          </label>
        </div>
      )}

      {/* Component checklist */}
      <div className="kicker" style={{ marginBottom: 10 }}>Scope modules ({calc.picked.length}/{teardown.components.length} selected)</div>
      <div className="grid c2" style={{ "--gap": "8px", marginBottom: 20 } as React.CSSProperties}>
        {teardown.components.map((c) => {
          const on = selected.has(c.id);
          return (
            <label
              key={c.id}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                padding: "10px 12px",
                borderRadius: 9,
                cursor: "pointer",
                background: on ? "var(--paper-2)" : "transparent",
                border: on ? "1px solid var(--rule-strong)" : "1px dashed var(--rule)",
                opacity: on ? 1 : 0.65,
              }}
            >
              <input type="checkbox" checked={on} onChange={() => toggle(c.id)} style={{ marginTop: 3 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between" style={{ gap: 8 }}>
                  <strong className="small" style={{ color: "var(--ink)" }}>{c.name}</strong>
                  <span className="tiny num muted">{fmtRange(c.days, "d")}</span>
                </div>
                <div className="tiny muted" style={{ marginTop: 2 }}>{c.description}</div>
                <div className="row" style={{ gap: 6, marginTop: 5 }}>
                  <span className="tag">{c.tier}</span>
                  {c.risk === "high" && <span className="tag accent">high risk</span>}
                </div>
              </div>
            </label>
          );
        })}
      </div>

      <div className="row between" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <a href={agentsUrl} className="btn accent sm">Download AGENTS.md</a>
          <a href={`${agentsUrl}&format=claude`} className="btn ghost sm">Download CLAUDE.md</a>
        </div>
        <button type="button" className="btn ghost sm" onClick={copyShare}>
          {copied ? "Link copied ✓" : "Copy scenario link"}
        </button>
      </div>
    </div>
  );
}
