"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PRIMARY_LINKS = [
  { href: "/teardowns", label: "Index" },
  { href: "/compare", label: "Compare" },
  { href: "/evals", label: "Evals" },
  { href: "/developers", label: "API & CLI" },
  { href: "/watchlist", label: "Watchlist" },
] as const;

const TOOL_LINKS = [
  { href: "/tools/fork-readiness", label: "GitHub fork-readiness", desc: "License, velocity & bus factor (0–100)" },
  { href: "/tools/estimate", label: "Estimate calculator", desc: "Team size, scope & budget" },
  { href: "/tools/stack-checker", label: "Stack checker", desc: "Headers, scripts, DNS & security" },
  { href: "/lock-in", label: "Lock-in & portability", desc: "Export & API signals" },
  { href: "/alternatives", label: "Open-source alternatives", desc: "Self-hostable prior art" },
  { href: "/badge", label: "Difficulty badges", desc: "Embeddable SVG for READMEs" },
  { href: "/generate", label: "Teardown generator", desc: "Analyze any public URL" },
] as const;

/**
 * Accessible mobile navigation drawer (visible <= 768px only).
 * Provides full parity with desktop primary navigation and tools menu.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div className="mobile-nav-root">
      <button
        ref={triggerRef}
        type="button"
        className="btn ghost sm mobile-nav-trigger"
        aria-expanded={open}
        aria-controls="mobile-nav-drawer"
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        onClick={() => setOpen((prev) => !prev)}
      >
        {open ? "Close" : "Menu"}
      </button>

      {open && (
        <>
          <div className="mobile-nav-backdrop" onClick={close} aria-hidden="true" />
          <nav id="mobile-nav-drawer" className="mobile-nav-drawer" aria-label="Mobile navigation">
            <div className="mobile-nav-inner">
              <div className="mobile-nav-section">
                {PRIMARY_LINKS.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`mobile-nav-link${active ? " active" : ""}`}
                      aria-current={active ? "page" : undefined}
                      onClick={close}
                    >
                      <span>{item.label}</span>
                      <span className="faint tiny" aria-hidden="true">→</span>
                    </Link>
                  );
                })}
              </div>

              <hr className="rule" style={{ margin: "12px 0" }} />

              <div className="mobile-nav-section">
                <div className="tiny faint" style={{ padding: "0 10px 6px" }}>Tools</div>
                {TOOL_LINKS.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`mobile-nav-tool${active ? " active" : ""}`}
                      aria-current={active ? "page" : undefined}
                      onClick={close}
                    >
                      <strong>{item.label}</strong>
                      <span>{item.desc}</span>
                    </Link>
                  );
                })}
              </div>

              <hr className="rule" style={{ margin: "12px 0" }} />

              <div className="row between" style={{ padding: "2px 4px 0" }}>
                <Link href="/methodology" className="small muted link" onClick={close}>
                  Methodology
                </Link>
                <Link href="/tools/fork-readiness" className="btn accent sm" onClick={close}>
                  Audit repo →
                </Link>
              </div>
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
