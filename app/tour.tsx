"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

type Page = "home" | "chat" | "review" | "my-dashboard" | "team-dashboard" | "skill-hub" | "knowledge";
type Role = "employee" | "admin";
type Side = "top" | "bottom" | "left" | "right";
type Rect = { top: number; left: number; width: number; height: number };

type TourCtx = {
  page: Page;
  skillCount: number;
  baselineSkillCount: number;
  hasAssistantBlock: boolean;
  composerFilled: boolean;
};

type TourStep = {
  id: string;
  target?: string;
  page?: Page[];
  pageLabel?: string;
  title: string;
  body: string;
  placement: Side;
  advance: "action" | "next";
  isDone?: (ctx: TourCtx) => boolean;
  nextEnabled?: (ctx: TourCtx) => boolean;
  hint?: string;
  exampleFill?: string;
};

const RING_PAD = 8;
const TARGET_MISSING_GRACE_MS = 600;
const START_DELAY_MS = 600;

function tourKey(userId: string) {
  return `humanify:tour:v1:${userId}`;
}

function readTourFlag(userId: string): string | null {
  // Storage can throw (Safari private mode); treat unreadable storage as "seen" so we never nag-loop.
  try { return localStorage.getItem(tourKey(userId)); } catch { return "done"; }
}

function writeTourFlag(userId: string, value: "done" | "skipped") {
  try { localStorage.setItem(tourKey(userId), value); } catch {}
}

function buildSteps(role: Role): TourStep[] {
  const dashboardPage: Page = role === "admin" ? "team-dashboard" : "my-dashboard";
  return [
    {
      id: "composer", target: '[data-tour="composer"]', page: ["home"], pageLabel: "Home", placement: "bottom", advance: "action",
      title: "Start with real work",
      body: "Every Skill begins as a real task. Describe something you actually need — audience, goal, and format included.",
      hint: "Type a prompt (or use the example) to continue.",
      exampleFill: "Draft a one-page summary of our Q3 product update for client stakeholders, in a confident, evidence-led tone.",
      isDone: (ctx) => ctx.composerFilled,
    },
    {
      id: "send", target: '.prompt-composer [aria-label="Send message"]', page: ["home"], pageLabel: "Home", placement: "bottom", advance: "action",
      title: "Send it to Humanify",
      body: "Humanify grounds your task in the context you're authorized to use, and may ask a few clarifying choices before it starts.",
      hint: "Click the send button to continue.",
      isDone: (ctx) => ctx.page === "chat" || ctx.page === "review",
    },
    {
      id: "result", page: ["chat", "review"], pageLabel: "your task", placement: "bottom", advance: "next",
      title: "Watch the work take shape",
      body: "Answer any clarifying choices, then review the result. When a task is done, Finish Task lets you approve what Humanify learned.",
      nextEnabled: (ctx) => ctx.hasAssistantBlock,
    },
    {
      id: "nav-skill-hub", target: '[data-tour="nav-skill-hub"]', placement: "right", advance: "action",
      title: "Make it reusable",
      body: "Good work shouldn't disappear when the chat ends. The Skill Hub is where proven methods live.",
      hint: "Open the Skill Hub to continue.",
      isDone: (ctx) => ctx.page === "skill-hub",
    },
    {
      id: "create-skill", target: '[data-tour="create-skill"]', page: ["skill-hub"], pageLabel: "the Skill Hub", placement: "bottom", advance: "action",
      title: "Create your first Skill",
      body: "Click + Create Skill — we'll pre-fill a workflow for you. Just click Generate, review the drafted method, and save it as your Skill.",
      hint: "Save a Skill to continue.",
      isDone: (ctx) => ctx.skillCount > ctx.baselineSkillCount,
    },
    {
      id: "skill-list", target: ".organization-list", page: ["skill-hub"], pageLabel: "the Skill Hub", placement: "bottom", advance: "next",
      title: "Your Skill is ready to reuse",
      body: "It stores the method, never client data. Click it anytime to run it on a new task — and validate it to make it publishable.",
    },
    {
      id: "nav-dashboard", target: '[data-tour="nav-dashboard"]', placement: "right", advance: "action",
      title: "See your work compound",
      body: "Your Dashboard shows how tasks, Skills, and Knowledge build on each other over time.",
      hint: "Open the Dashboard to continue.",
      isDone: (ctx) => ctx.page === "my-dashboard" || ctx.page === "team-dashboard",
    },
    {
      id: "usage", target: role === "admin" ? ".team-metrics" : ".usage-card", page: [dashboardPage], pageLabel: "your Dashboard", placement: "bottom", advance: "next",
      title: "Track what compounds",
      body: "Token usage shows activity; Skills and Knowledge show capability. That's the loop: work once, reuse everywhere. You're all set.",
    },
  ];
}

function placePopover(rect: Rect, size: { width: number; height: number }, preferred: Side) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const GAP = 14;
  const MARGIN = 12;
  const opposite: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };
  const compute = (side: Side) => {
    switch (side) {
      case "top": return { top: rect.top - GAP - size.height, left: rect.left + rect.width / 2 - size.width / 2, side };
      case "bottom": return { top: rect.top + rect.height + GAP, left: rect.left + rect.width / 2 - size.width / 2, side };
      case "left": return { top: rect.top + rect.height / 2 - size.height / 2, left: rect.left - GAP - size.width, side };
      case "right": return { top: rect.top + rect.height / 2 - size.height / 2, left: rect.left + rect.width + GAP, side };
    }
  };
  const fits = (pos: { top: number; left: number; side: Side }) =>
    pos.side === "top" ? pos.top >= MARGIN
    : pos.side === "bottom" ? pos.top + size.height <= vh - MARGIN
    : pos.side === "left" ? pos.left >= MARGIN
    : pos.left + size.width <= vw - MARGIN;
  let pos = compute(preferred);
  if (!fits(pos)) {
    const alt = compute(opposite[preferred]);
    pos = fits(alt) ? alt : { top: rect.top + rect.height + GAP, left: rect.left + rect.width / 2 - size.width / 2, side: "bottom" };
  }
  const left = Math.min(Math.max(pos.left, MARGIN), Math.max(MARGIN, vw - size.width - MARGIN));
  const top = Math.min(Math.max(pos.top, MARGIN), Math.max(MARGIN, vh - size.height - MARGIN));
  // Arrow points at the target center; hidden when clamping pushed it off the popover edge.
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const HALF = 5;
  let arrow: { top: number; left: number } | null = null;
  if (pos.side === "top" || pos.side === "bottom") {
    if (cx >= left + 16 && cx <= left + size.width - 16) {
      arrow = { top: pos.side === "bottom" ? top - HALF : top + size.height - HALF, left: cx - HALF };
    }
  } else if (cy >= top + 16 && cy <= top + size.height - 16) {
    arrow = { top: cy - HALF, left: pos.side === "right" ? left - HALF : left + size.width - HALF };
  }
  return { top, left, side: pos.side, arrow };
}

// The example that gets pre-filled into the Create Skill modal during step 5.
const SKILL_EXAMPLE = "Summarize a client meeting into a structured recap: key decisions, open questions, action items with owners, and a draft follow-up email in our team's tone.";

function fillTextarea(selector: string, text: string) {
  const el = document.querySelector<HTMLTextAreaElement>(selector);
  if (!el) return false;
  // Write through the native setter so React's controlled state picks it up.
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  setter?.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
  return true;
}

export function ProductTour({ userId, role, page, skillCount, conversationCount, replayNonce = 0 }: {
  userId: string; role: Role; page: Page; skillCount: number; conversationCount: number; replayNonce?: number;
}) {
  const steps = useMemo(() => buildSteps(role), [role]);
  const [status, setStatus] = useState<"idle" | "active" | "finished">("idle");
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [targetMissing, setTargetMissing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [hasAssistantBlock, setHasAssistantBlock] = useState(false);
  const [composerFilled, setComposerFilled] = useState(false);
  const [popPos, setPopPos] = useState<ReturnType<typeof placePopover> | null>(null);
  const [baselineSkillCount, setBaselineSkillCount] = useState(0);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const step = steps[stepIndex];
  const wrongPage = status === "active" && !!step?.page && !step.page.includes(page);
  const docked = !step?.target || wrongPage || targetMissing;

  const finish = useCallback((reason: "done" | "skipped") => {
    writeTourFlag(userId, reason);
    setStatus("finished");
  }, [userId]);

  const goTo = useCallback((index: number) => {
    if (index >= steps.length) { finish("done"); return; }
    if (steps[index].id === "create-skill") setBaselineSkillCount(skillCount);
    setStepIndex(index);
  }, [steps, skillCount, finish]);

  // Start once: fresh account (no data), landed on Home, no flag stored.
  useEffect(() => {
    if (status !== "idle") return;
    if (readTourFlag(userId)) { setStatus("finished"); return; }
    if (page !== "home") return;
    if (conversationCount > 0 || skillCount > 0) { setStatus("finished"); return; }
    const timer = setTimeout(() => { setStatus("active"); setStepIndex(0); }, START_DELAY_MS);
    return () => clearTimeout(timer);
  }, [status, userId, page, conversationCount, skillCount]);

  // Manual replay from the Home "guided tour" button restarts regardless of the stored flag.
  useEffect(() => {
    if (!replayNonce) return;
    setStepIndex(0);
    setStatus("active");
  }, [replayNonce]);

  // During the create-skill step, pre-fill the modal's prompt with an example
  // workflow the moment the modal opens, so the user only has to Generate + Save.
  const modalFilled = useRef(false);
  useEffect(() => {
    if (status !== "active" || !modalOpen) { modalFilled.current = false; return; }
    if (modalFilled.current || steps[stepIndex]?.id !== "create-skill") return;
    const el = document.querySelector<HTMLTextAreaElement>(".create-skill-prompt");
    if (!el || el.value.trim()) return;
    modalFilled.current = fillTextarea(".create-skill-prompt", SKILL_EXAMPLE);
  }, [status, modalOpen, stepIndex, steps]);

  // Escape skips from anywhere.
  useEffect(() => {
    if (status !== "active") return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") finish("skipped"); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, finish]);

  // Auto-advance when the current step's condition is met (cascades one step per pass).
  useEffect(() => {
    if (status !== "active" || !step?.isDone) return;
    const ctx: TourCtx = { page, skillCount, baselineSkillCount, hasAssistantBlock, composerFilled };
    if (step.isDone(ctx)) goTo(stepIndex + 1);
  }, [status, step, stepIndex, page, skillCount, baselineSkillCount, hasAssistantBlock, composerFilled, goTo]);

  // Measurement loop: tracks the target through resizes, container scrolls, and streaming layout
  // shifts, and observes the DOM facts the step conditions need (modals, first assistant reply,
  // composer content). setState calls bail out unless the value actually changed.
  useEffect(() => {
    if (status !== "active") return;
    let raf = 0;
    let missingSince: number | null = null;
    let last: Rect | null = null;
    const selector = wrongPage ? undefined : step?.target;
    const loop = () => {
      setModalOpen(!!document.querySelector(".modal-backdrop"));
      setHasAssistantBlock(!!document.querySelector(".assistant-block:not(.thinking)"));
      const textarea = document.querySelector<HTMLTextAreaElement>(".prompt-composer textarea");
      setComposerFilled(!!textarea && textarea.value.trim().length > 0);
      const el = selector ? document.querySelector(selector) : null;
      if (el) {
        missingSince = null;
        const r = el.getBoundingClientRect();
        const next: Rect = { top: r.top - RING_PAD, left: r.left - RING_PAD, width: r.width + RING_PAD * 2, height: r.height + RING_PAD * 2 };
        if (!last || Math.abs(last.top - next.top) > 0.5 || Math.abs(last.left - next.left) > 0.5 || Math.abs(last.width - next.width) > 0.5 || Math.abs(last.height - next.height) > 0.5) {
          last = next;
          setTargetRect(next);
        }
        setTargetMissing(false);
      } else if (selector) {
        if (missingSince === null) missingSince = performance.now();
        if (performance.now() - missingSince > TARGET_MISSING_GRACE_MS) { setTargetMissing(true); setTargetRect(null); }
      } else {
        setTargetRect(null);
        setTargetMissing(false);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, stepIndex, step?.target, wrongPage]);

  useLayoutEffect(() => {
    if (status !== "active" || docked || !targetRect || !popoverRef.current || !step) { setPopPos(null); return; }
    const el = popoverRef.current;
    setPopPos(placePopover(targetRect, { width: el.offsetWidth, height: el.offsetHeight }, step.placement));
  }, [status, docked, targetRect, stepIndex, step]);

  if (status !== "active" || modalOpen || !step) return null;

  const ctx: TourCtx = { page, skillCount, baselineSkillCount, hasAssistantBlock, composerFilled };
  const spotlight = !docked && targetRect ? targetRect : null;
  const isLast = stepIndex === steps.length - 1;
  const nextDisabled = step.advance === "next" && !!step.nextEnabled && !step.nextEnabled(ctx);

  return (
    <>
      {spotlight && (
        <>
          <div className="tour-dim" style={{ top: 0, left: 0, right: 0, height: Math.max(0, spotlight.top) }} />
          <div className="tour-dim" style={{ top: spotlight.top + spotlight.height, left: 0, right: 0, bottom: 0 }} />
          <div className="tour-dim" style={{ top: spotlight.top, left: 0, width: Math.max(0, spotlight.left), height: spotlight.height }} />
          <div className="tour-dim" style={{ top: spotlight.top, left: spotlight.left + spotlight.width, right: 0, height: spotlight.height }} />
          <div className="tour-ring" style={{ top: spotlight.top, left: spotlight.left, width: spotlight.width, height: spotlight.height }} />
          {popPos?.arrow && <span className={`tour-popover-arrow arrow-${popPos.side}`} style={{ top: popPos.arrow.top, left: popPos.arrow.left }} />}
        </>
      )}
      <div
        ref={popoverRef}
        className={`tour-popover ${docked ? "docked" : ""}`}
        role="dialog"
        aria-label={step.title}
        aria-live="polite"
        style={docked ? undefined : popPos ? { top: popPos.top, left: popPos.left } : { top: 0, left: 0, visibility: "hidden" }}
      >
        <span className="tour-step-count">Step {stepIndex + 1} of {steps.length}</span>
        {wrongPage ? (
          <>
            <h3>Picking up where you left off</h3>
            <p>Head back to {step.pageLabel || "the previous page"} to continue the tour, or skip it for now.</p>
          </>
        ) : (
          <>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
            {step.exampleFill && (
              <button className="tour-example" type="button" onClick={() => fillTextarea(".prompt-composer textarea", step.exampleFill!)}>
                Try an example: “{step.exampleFill}”
              </button>
            )}
          </>
        )}
        <div className="tour-actions">
          <button className="tour-skip" type="button" onClick={() => finish("skipped")}>Skip tour</button>
          {!wrongPage && step.advance === "next" && (
            <button className="primary-action" type="button" disabled={nextDisabled} onClick={() => goTo(stepIndex + 1)}>
              {isLast ? "Finish" : "Next"}
            </button>
          )}
          {!wrongPage && step.advance === "action" && step.hint && (
            <span className="tour-hint"><span className="pulse-dot" />{step.hint}</span>
          )}
        </div>
      </div>
    </>
  );
}
