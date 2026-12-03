"use client";

import { useMemo, useState } from "react";
import type { Teardown } from "@/lib/schema";
import { componentsUpTo, fmtRange, type Tier } from "@/lib/scoring";

const AI_MODES = [
  { id: "agent", label: "AI-agent first", mult: 1.0 },
  { id: "assisted", label: "Copilot-assisted", mult: 1.45 },
  { id: "manual", label: "No AI", mult: 2.1 },
] as const;

/**
 * Flush hairline-structured build estimator (zero nested cards).
 * Models Brooks's Law team scaling, AI workflow speed, day rate, and component scope.
 */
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

    const effectiveParallel = Math.pow(teamSize, 0.74);
    const personLo = Math.round(baseLo * aiMult * calMult * (1 + (teamSize - 1) * 0.12));
    const personHi = Math.round(baseHi * aiMult * calMult * (1 + (teamSize - 1) * 0.12));
    const calLo = Math.max(1, Math.round((baseLo * aiMult * calMult) / effectiveParallel));
    const calHi = Math.max(calLo, Math.round((baseHi * aiMult * calMult) / effectiveParallel));

    return {
      picked,
      personDays: [personLo, personHi] as [number, number],
      calendarDays: [calLo, calHi] as [number, number],
      cost: [personLo * dayRate, personHi * dayRate] as [number, number],
    };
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
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <div className="row between" style={{ gap: 12 }}>
        <div className="seg" role="group" aria-label="Scope preset">
          {(["core", "mvp", "parity"] as Tier[]).map((t) => (
            <button key={t} type="button" aria-pressed={tier === t} onClick={() => applyTier(t)}>
              {t === "core" ? "Core" : t === "mvp" ? "Full MVP" : "Near-parity"}
            </button>
          ))}
        </div>

        <div className="seg" role="group" aria-label="AI workflow">
          {AI_MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={aiMode === m.id} onClick={() => setAiMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hairline-separated stat strip (zero card-in-card nesting) */}
      <div className="stat-strip">
        <div className="stat-cell">
          <div className="tiny faint">Calendar time</div>
          <div className="num" style={{ fontSize: "1.65rem", fontWeight: 500, color: "var(--ink)", marginTop: 4 }}>
            {fmtRange(calc.calendarDays)}
          </div>
          <div className="tiny faint" style={{ marginTop: 2 }}>
            ~{Math.ceil(calc.calendarDays[0] / 5)}–{Math.ceil(calc.calendarDays[1] / 5)} weeks · {teamSize} dev{teamSize > 1 ? "s" : ""}
          </div>
        </div>
        <div className="stat-cell">
          <div className="tiny faint">Total effort</div>
          <div className="num" style={{ fontSize: "1.65rem", fontWeight: 500, color: "var(--ink)", marginTop: 4 }}>
            {fmtRange(calc.personDays, "p-days")}
          </div>
          <div className="tiny faint" style={{ marginTop: 2 }}>
            Includes {fmtRange(teardown.foundationDays)} foundation
          </div>
        </div>
        <div className="stat-cell">
          <div className="tiny faint">Engineering budget</div>
          <div className="num" style={{ fontSize: "1.65rem", fontWeight: 500, color: "var(--accent)", marginTop: 4 }}>
            {fmtMoney(calc.cost[0])}–{fmtMoney(calc.cost[1])}
          </div>
          <div className="tiny faint" style={{ marginTop: 2 }}>
            {fmtMoney(dayRate)}/dev-day · Brooks&apos;s Law overhead
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="grid c2" style={{ "--gap": "24px" } as React.CSSProperties}>
        <div className="field">
          <div className="row between" style={{ marginBottom: 4 }}>
            <label className="tiny muted" htmlFor={`team-${teardown.slug}`}>Team size</label>
            <span className="tiny num">{teamSize} developer{teamSize > 1 ? "s" : ""}</span>
          </div>
          <input id={`team-${teardown.slug}`} type="range" min={1} max={8} value={teamSize} onChange={(e) => setTeamSize(Number(e.target.value))} />
        </div>

        <div className="field">
          <div className="row between" style={{ marginBottom: 4 }}>
            <label className="tiny muted" htmlFor={`rate-${teardown.slug}`}>Blended day rate</label>
            <span className="tiny num">{fmtMoney(dayRate)}/day</span>
          </div>
          <input id={`rate-${teardown.slug}`} type="range" min={200} max={2000} step={50} value={dayRate} onChange={(e) => setDayRate(Number(e.target.value))} />
        </div>
      </div>

      {calibrationRatio && (
        <div className="callout accent row between">
          <span className="small">
            {calibrationCount} community build log{calibrationCount > 1 ? "s" : ""} averaged <span className="num">{calibrationRatio}×</span> our baseline.
          </span>
          <label className="row small" style={{ gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={useCalibration} onChange={(e) => setUseCalibration(e.target.checked)} style={{ accentColor: "var(--accent)" }} />
            Apply calibration
          </label>
        </div>
      )}

      {/* Clean checklist table instead of boxy cards */}
      <div>
        <div className="row between" style={{ marginBottom: 8 }}>
          <span className="tiny faint">Modules ({calc.picked.length} of {teardown.components.length} included)</span>
          <span className="tiny faint">1 dev + AI baseline</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <tbody>
              {teardown.components.map((c) => {
                const on = selected.has(c.id);
                return (
                  <tr key={c.id} style={{ opacity: on ? 1 : 0.48 }}>
                    <td style={{ width: 32 }}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(c.id)}
                        aria-label={`Include ${c.name}`}
                        style={{ cursor: "pointer", accentColor: "var(--accent)" }}
                      />
                    </td>
                    <td>
                      <strong style={{ display: "block" }}>{c.name}</strong>
                      <span className="tiny faint">{c.description}</span>
                    </td>
                    <td className="tiny mono faint" style={{ whiteSpace: "nowrap" }}>{c.tier}</td>
                    <td className="tiny mono" style={{ whiteSpace: "nowrap", color: c.risk === "high" ? "var(--accent)" : "var(--ink-3)" }}>
                      {c.risk === "high" ? "high risk" : c.risk}
                    </td>
                    <td className="num small" style={{ textAlign: "right", whiteSpace: "nowrap", color: "var(--ink)" }}>
                      {fmtRange(c.days, "d")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="row between" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <a href={agentsUrl} className="btn accent sm">Download AGENTS.md</a>
          <a href={`${agentsUrl}&format=claude`} className="btn ghost sm">CLAUDE.md</a>
        </div>
        <button type="button" className="btn ghost sm" onClick={copyShare}>
          {copied ? "Link copied" : "Copy scenario link"}
        </button>
      </div>
    </div>
  );
}
