"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

type Page = "home" | "chat" | "my-dashboard" | "team-dashboard" | "skill-hub";
type Role = "employee" | "admin";
type SkillGroup = "local" | "uploaded" | "downloaded";
type ScenarioId = "finance" | "growth" | "briefing" | "market";

type ChatScenario = {
  id: ScenarioId;
  title: string;
  prompt: string;
  attachment?: string;
  recommendation: string;
  details: Array<{ label: string; value: string }>;
  generating: string;
  ready: string;
  output: { name: string; meta: string; mark: string };
  usedSkill: string;
  createdSkill: string;
  sources: Array<{ title: string; meta: string; type: "document" | "link" }>;
  knowledge: Array<{ title: string; meta: string }>;
};

type SkillItem = {
  id: number;
  name: string;
  creator?: string;
  team?: string;
  department?: string;
};

const recentSkills = ["Financial Slide Maker", "Client Report Analyzer", "Market Research Assistant", "Data Storyteller"];
const recentChats = ["Prepare today's finance review", "Analyze Q2 customer growth", "Build a client briefing", "Summarize market signals"];

const chatScenarios: Record<ScenarioId, ChatScenario> = {
  finance: {
    id: "finance",
    title: "Financial Review Presentation",
    prompt: "Based on this financial report, create a presentation for today's meeting.",
    attachment: "Financial Report.docx",
    recommendation: "Based on the client's presentation preferences, I recommend a concise executive summary with a minimal blue visual style.",
    details: [
      { label: "Topic", value: "Financial Performance Review" },
      { label: "Audience", value: "Executive Leadership" },
      { label: "Visual Style", value: "Minimal, Corporate Blue" },
    ],
    generating: "Generating your presentation...",
    ready: "Your presentation is ready.",
    output: { name: "Financial Report Presentation.pptx", meta: "Presentation · 4.8 MB", mark: "P" },
    usedSkill: "Presentation Builder",
    createdSkill: "Financial Report Slide Maker",
    sources: [
      { title: "Financial Report.docx", meta: "User Upload", type: "document" },
      { title: "Northstar Investor Brief", meta: "Retrieved Source", type: "link" },
    ],
    knowledge: [
      { title: "Client Financial Context", meta: "Client Knowledge" },
      { title: "Executive Presentation Preferences", meta: "Company Knowledge" },
    ],
  },
  growth: {
    id: "growth",
    title: "Q2 Customer Growth Analysis",
    prompt: "Analyze the Q2 customer data and explain what is driving growth across regions and customer segments.",
    attachment: "Q2_Customer_Data.csv",
    recommendation: "Based on the company's growth targets and customer segment definitions, I recommend comparing quarter-over-quarter revenue, retention, and regional performance.",
    details: [
      { label: "Analysis Scope", value: "Q2 Customer Growth" },
      { label: "Breakdown", value: "Region and Customer Segment" },
      { label: "Output", value: "Executive Insight Summary" },
    ],
    generating: "Analyzing customer growth data...",
    ready: "Your analysis is ready.",
    output: { name: "Q2 Customer Growth Analysis.xlsx", meta: "Workbook · 2.1 MB", mark: "X" },
    usedSkill: "Data Analytics",
    createdSkill: "Customer Growth Analysis",
    sources: [
      { title: "Q2_Customer_Data.csv", meta: "User Upload", type: "document" },
      { title: "Regional Sales Dashboard", meta: "Retrieved Source", type: "link" },
    ],
    knowledge: [
      { title: "2026 Growth Targets", meta: "Company Knowledge" },
      { title: "Customer Segment Definitions", meta: "Company Knowledge" },
    ],
  },
  briefing: {
    id: "briefing",
    title: "Northstar Client Briefing",
    prompt: "Build a concise client briefing for tomorrow's Northstar Capital meeting.",
    attachment: "Northstar_Meeting_Notes.docx",
    recommendation: "I recommend focusing the briefing on the client's growth priorities, open decisions, and the three risks most relevant to tomorrow's meeting.",
    details: [
      { label: "Objective", value: "Prepare for Client Meeting" },
      { label: "Audience", value: "Account and Strategy Teams" },
      { label: "Tone", value: "Concise and Decision-Oriented" },
    ],
    generating: "Building your client briefing...",
    ready: "Your client briefing is ready.",
    output: { name: "Northstar Client Briefing.pdf", meta: "PDF Document · 1.7 MB", mark: "B" },
    usedSkill: "Client Brief Builder",
    createdSkill: "Northstar Meeting Brief",
    sources: [
      { title: "Northstar_Meeting_Notes.docx", meta: "User Upload", type: "document" },
      { title: "Northstar Account Plan", meta: "Retrieved Source", type: "document" },
    ],
    knowledge: [
      { title: "Northstar Growth Priorities", meta: "Client Knowledge" },
      { title: "Account Communication Style", meta: "Company Knowledge" },
    ],
  },
  market: {
    id: "market",
    title: "Market Signals Summary",
    prompt: "Summarize the latest market signals for our strategy team.",
    recommendation: "I recommend organizing the brief around competitive moves, demand shifts, and the implications that require a decision this week.",
    details: [
      { label: "Market", value: "Enterprise AI Services" },
      { label: "Time Horizon", value: "Last 30 Days" },
      { label: "Audience", value: "Strategy Team" },
    ],
    generating: "Synthesizing current market signals...",
    ready: "Your market brief is ready.",
    output: { name: "Market Signals Brief.docx", meta: "Document · 980 KB", mark: "D" },
    usedSkill: "Market Research Assistant",
    createdSkill: "Monthly Market Signal Brief",
    sources: [
      { title: "Industry Outlook", meta: "Retrieved Source", type: "link" },
      { title: "Competitor Activity Log.xlsx", meta: "Company Source", type: "document" },
    ],
    knowledge: [
      { title: "Strategic Priorities", meta: "Company Knowledge" },
      { title: "Competitive Landscape", meta: "Company Knowledge" },
    ],
  },
};

const chatScenarioByTitle: Record<string, ScenarioId> = {
  "Prepare today's finance review": "finance",
  "Analyze Q2 customer growth": "growth",
  "Build a client briefing": "briefing",
  "Summarize market signals": "market",
};

const initialMySkills: Record<SkillGroup, SkillItem[]> = {
  local: [
    { id: 1, name: "Meeting Notes Synthesizer" },
    { id: 2, name: "Research Brief Builder" },
    { id: 3, name: "Campaign Copy Reviewer" },
  ],
  uploaded: [
    { id: 4, name: "Client Report Analyzer" },
    { id: 5, name: "Data Storyteller" },
    { id: 6, name: "Executive Summary Writer" },
  ],
  downloaded: [
    { id: 7, name: "Market Research Assistant" },
    { id: 8, name: "Contract Risk Scanner" },
    { id: 9, name: "Sales Forecast Helper" },
  ],
};

const organizationSkills: SkillItem[] = [
  { id: 21, name: "Financial Slide Maker", creator: "Sebastian", team: "Strategy", department: "Finance" },
  { id: 22, name: "Client Report Analyzer", creator: "Yi Wu", team: "Advisory", department: "Consulting" },
  { id: 23, name: "Market Research Assistant", creator: "Youran", team: "Research", department: "Marketing" },
  { id: 24, name: "Contract Risk Scanner", creator: "Kim", team: "Operations", department: "Legal" },
  { id: 25, name: "Sales Forecast Helper", creator: "Amelia", team: "Growth", department: "Sales" },
];

const people = [
  { name: "Yi Wu", initials: "YW", tokens: 15200, skills: 12, team: "Advisory", department: "Consulting" },
  { name: "Sebastian", initials: "SB", tokens: 20000, skills: 15, team: "Strategy", department: "Finance" },
  { name: "Youran", initials: "YR", tokens: 13000, skills: 20, team: "Research", department: "Marketing" },
  { name: "Kim", initials: "KM", tokens: 10000, skills: 8, team: "Operations", department: "Legal" },
  { name: "Amelia", initials: "AM", tokens: 18400, skills: 14, team: "Growth", department: "Sales" },
];

const knowledgeGroups = [
  { title: "Company Knowledge", items: ["Brand Guidelines", "Internal Policies", "Executive Communication Style", "Product Positioning"] },
  { title: "Northstar Capital", items: ["Financial Context", "Presentation Preferences", "Growth Priorities", "Risk Profile"] },
  { title: "Arcadia Retail", items: ["Market Research", "Campaign History", "Customer Segments", "Brand Voice"] },
];

function formatTokens(value: number) {
  if (value < 1000) return String(value);
  return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}K`;
}

function InitialsAvatar({ initials, small = false }: { initials: string; small?: boolean }) {
  return <span className={`avatar ${small ? "avatar-small" : ""}`}>{initials}</span>;
}

function SquareIcon({ tone = "neutral" }: { tone?: "neutral" | "violet" | "blue" }) {
  return <span className={`shape-icon square-icon ${tone}`} aria-hidden="true" />;
}

function CircleIcon() {
  return <span className="shape-icon circle-icon" aria-hidden="true" />;
}

function TriangleIcon() {
  return <span className="shape-icon triangle-icon" aria-hidden="true" />;
}

function DocumentIcon() {
  return <span className="document-icon" aria-hidden="true">▤</span>;
}

function LinkIcon() {
  return <span className="link-icon" aria-hidden="true">↗</span>;
}

function IconButton({ label, children, onClick, disabled = false }: { label: string; children: React.ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

function Sidebar({
  page,
  role,
  onNavigate,
  onNewChat,
  onRoleChange,
  onSkillSelect,
  onChatSelect,
}: {
  page: Page;
  role: Role;
  onNavigate: (page: Page) => void;
  onNewChat: () => void;
  onRoleChange: (role: Role) => void;
  onSkillSelect: (skill: string) => void;
  onChatSelect: (chat: string) => void;
}) {
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [chatsOpen, setChatsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const dashboardPage: Page = role === "employee" ? "my-dashboard" : "team-dashboard";

  return (
    <aside className="sidebar">
      <div className="brand-row">
        <button className="wordmark" type="button" onClick={() => onNavigate("home")}>Humanify</button>
        <IconButton label="Start a new chat" onClick={onNewChat}>+</IconButton>
      </div>

      <nav className="primary-nav" aria-label="Primary navigation">
        <button className={`nav-button ${page === dashboardPage ? "active" : ""}`} type="button" onClick={() => onNavigate(dashboardPage)}>
          <span className="dashboard-glyph" aria-hidden="true">◔</span>
          Dashboard
        </button>
        <button className={`nav-button ${page === "skill-hub" ? "active" : ""}`} type="button" onClick={() => onNavigate("skill-hub")}>
          <span className="toolkit-glyph" aria-hidden="true">▣</span>
          Skill Hub
        </button>
      </nav>

      <SidebarSection
        title="Skills"
        items={skillsOpen ? recentSkills : recentSkills.slice(0, 2)}
        type="skill"
        expanded={skillsOpen}
        onToggle={() => setSkillsOpen((value) => !value)}
        onSelect={onSkillSelect}
      />
      <SidebarSection
        title="Chats"
        items={chatsOpen ? recentChats : recentChats.slice(0, 2)}
        type="chat"
        expanded={chatsOpen}
        onToggle={() => setChatsOpen((value) => !value)}
        onSelect={onChatSelect}
      />

      <div className="profile-wrap">
        {profileOpen && (
          <div className="profile-popover">
            <p className="eyebrow">Prototype Preview</p>
            <button className={role === "employee" ? "selected" : ""} type="button" onClick={() => { onRoleChange("employee"); setProfileOpen(false); }}>
              Employee View
            </button>
            <button className={role === "admin" ? "selected" : ""} type="button" onClick={() => { onRoleChange("admin"); setProfileOpen(false); }}>
              Admin View
            </button>
            <p className="popover-note">Role switching is available only in this prototype.</p>
          </div>
        )}
        <button className="profile" type="button" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen}>
          <InitialsAvatar initials="YW" />
          <span>
            <strong>Yi Wu</strong>
            <small>{role === "employee" ? "Employee Mode" : "Admin Mode"}</small>
          </span>
          <span className="profile-caret">⌃</span>
        </button>
      </div>
    </aside>
  );
}

function SidebarSection({ title, items, type, expanded, onToggle, onSelect }: { title: string; items: string[]; type: "skill" | "chat"; expanded: boolean; onToggle: () => void; onSelect: (item: string) => void }) {
  return (
    <section className="sidebar-section">
      <h2>{title}</h2>
      <div className="sidebar-items">
        {items.map((item) => (
          <button type="button" key={item} onClick={() => onSelect(item)}>
            {type === "skill" ? <SquareIcon /> : <CircleIcon />}
            <span>{item}</span>
          </button>
        ))}
        <button className="ellipsis-row" type="button" onClick={onToggle} aria-label={expanded ? `Show fewer ${title}` : `Show all ${title}`}>
          {type === "skill" ? <SquareIcon /> : <CircleIcon />}
          <span>{expanded ? "Show less" : "•••"}</span>
        </button>
      </div>
    </section>
  );
}

function MainPage({ onSend, onDemo, onPlaceholder }: { onSend: (prompt: string, attached: boolean) => void; onDemo: () => void; onPlaceholder: (label: string) => void }) {
  const [prompt, setPrompt] = useState("");
  const [attached, setAttached] = useState(false);

  return (
    <main className="main-page page-scroll">
      <div className="home-content">
        <div className="home-kicker"><span className="pulse-dot" /> Enterprise intelligence, made reusable</div>
        <h1>What should we work on?</h1>
        <div className="prompt-composer">
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Work with Humanify" aria-label="Message Humanify" />
          {attached && <div className="attachment-chip"><DocumentIcon /> Financial Report.docx <button type="button" onClick={() => setAttached(false)} aria-label="Remove attachment">×</button></div>}
          <div className="composer-actions">
            <IconButton label="Attach files" onClick={() => setAttached(true)}>+</IconButton>
            <IconButton label="Send message" disabled={!prompt.trim()} onClick={() => onSend(prompt, attached)}>↑</IconButton>
          </div>
        </div>

        <div className="quick-heading">
          <span>Quick Start</span>
          <button className="demo-button" type="button" onClick={onDemo}><span>▶</span> Run Demo</button>
        </div>
        <div className="quick-grid">
          <QuickCard number="01" title="Create a Skill" description="Turn a proven workflow into a reusable team capability." onClick={() => onPlaceholder("Create a Skill")} />
          <QuickCard number="02" title="Manage Client Knowledge" description="Keep client context organized, current, and ready to use." onClick={() => onPlaceholder("Manage Client Knowledge")} />
          <QuickCard number="03" title="Manage Company Knowledge" description="Connect shared standards, context, and institutional memory." onClick={() => onPlaceholder("Manage Company Knowledge")} />
        </div>
      </div>
    </main>
  );
}

function QuickCard({ number, title, description, onClick }: { number: string; title: string; description: string; onClick: () => void }) {
  return (
    <button className="quick-card" type="button" onClick={onClick}>
      <span className="quick-number">{number}</span>
      <strong>{title}</strong>
      <p>{description}</p>
      <span className="card-arrow">↗</span>
    </button>
  );
}

function ChatPage({ prompt, demo, attached, scenario }: { prompt: string; demo: boolean; attached: boolean; scenario: ChatScenario }) {
  const [stage, setStage] = useState(demo ? 0 : 4);
  const [created, setCreated] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [panelWidth, setPanelWidth] = useState(33);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!demo || stage >= 4) return;
    const timer = window.setTimeout(() => setStage((value) => value + 1), stage === 0 ? 700 : 1150);
    return () => window.clearTimeout(timer);
  }, [demo, stage]);

  const startResize = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const onMove = (moveEvent: PointerEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const next = ((rect.right - moveEvent.clientX) / rect.width) * 100;
      setPanelWidth(Math.max(24, Math.min(46, next)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  return (
    <main className="chat-page" ref={containerRef}>
      <section className="conversation" style={{ width: `${100 - panelWidth}%` }}>
        <div className="conversation-header">
          <div><span className="eyebrow">Active Task</span><h1>{scenario.title}</h1></div>
          <span className={`status-pill ${stage < 4 ? "working" : ""}`}>{stage < 4 ? "In progress" : "Ready"}</span>
        </div>
        <div className="conversation-scroll">
          <div className="user-message">
            <div>
              <p>{prompt || scenario.prompt}</p>
              {attached && scenario.attachment && <span className="message-file"><DocumentIcon /> {scenario.attachment}</span>}
            </div>
            <InitialsAvatar initials="YW" />
          </div>

          {stage >= 1 && (
            <div className="assistant-block fade-up">
              <AssistantMark />
              <div className="assistant-content">
                <h2>Details Confirmation</h2>
                <p className="assistant-copy">{scenario.recommendation}</p>
                <div className="confirmation-card">
                  {scenario.details.map((detail, index) => <ConfirmationRow key={detail.label} label={detail.label} value={detail.value} delay={index} />)}
                </div>
              </div>
            </div>
          )}

          {stage >= 2 && stage < 3 && <div className="generation-line"><span className="spinner" /> {scenario.generating}</div>}

          {stage >= 3 && (
            <div className="assistant-block fade-up">
              <AssistantMark />
              <div className="assistant-content">
                <p className="assistant-copy">{scenario.ready}</p>
                <div className="file-card">
                  <div className={`file-type file-${scenario.id}`}>{scenario.output.mark}</div>
                  <div><strong>{scenario.output.name}</strong><small>{scenario.output.meta}</small></div>
                  <button type="button" onClick={() => window.alert("Demo download complete.")}>Download <span>↓</span></button>
                </div>
              </div>
            </div>
          )}

          {stage >= 4 && !declined && (
            <div className="assistant-block fade-up reflection-block">
              <AssistantMark />
              <div className="assistant-content">
                {created ? (
                  <div className="success-message"><span>✓</span><div><strong>Skill created</strong><p>{scenario.createdSkill} is now available in your Skill Hub.</p></div></div>
                ) : (
                  <>
                    <h2>Make this work reusable?</h2>
                    <p className="assistant-copy">Would you like to save this process as a reusable Skill?</p>
                    <div className="decision-actions">
                      <button className="primary-action" type="button" onClick={() => setCreated(true)}>Create Skill</button>
                      <button className="secondary-action" type="button" onClick={() => setDeclined(true)}>Not Now</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
          {declined && <div className="quiet-end">This task is complete. The workflow was not saved as a Skill.</div>}
        </div>
        <div className="chat-composer"><span>Ask a follow-up...</span><button type="button" aria-label="Send follow-up">↑</button></div>
      </section>

      <button className="resize-handle" type="button" onPointerDown={startResize} aria-label="Resize context panel"><span /></button>

      <aside className="context-panel" style={{ width: `${panelWidth}%` }}>
        <ContextSection title="Sources" count={scenario.sources.length}>
          {scenario.sources.map((source) => <ContextItem key={source.title} icon={source.type === "document" ? <DocumentIcon /> : <LinkIcon />} title={source.title} meta={source.meta} />)}
        </ContextSection>
        <ContextSection title="Skills" count={created ? 2 : 1}>
          <ContextItem icon={<SquareIcon tone="blue" />} title={scenario.usedSkill} meta="Used Skill" badge="Used" />
          {created && <ContextItem icon={<SquareIcon tone="violet" />} title={scenario.createdSkill} meta="Created in this task" badge="Created" />}
        </ContextSection>
        <ContextSection title="Knowledge" count={scenario.knowledge.length}>
          {scenario.knowledge.map((item) => <ContextItem key={item.title} icon={<TriangleIcon />} title={item.title} meta={item.meta} />)}
        </ContextSection>
      </aside>
    </main>
  );
}

function AssistantMark() {
  return <span className="assistant-mark" aria-label="Humanify">H</span>;
}

function ConfirmationRow({ label, value, delay }: { label: string; value: string; delay: number }) {
  return (
    <div className="confirmation-row" style={{ animationDelay: `${delay * 160}ms` }}>
      <span><small>{label}</small><strong>{value}</strong></span><span className="checkmark">✓</span>
    </div>
  );
}

function ContextSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <section className="context-section"><div className="context-heading"><h2>{title}</h2><span>{count}</span></div><div className="context-items">{children}</div></section>;
}

function ContextItem({ icon, title, meta, badge }: { icon: React.ReactNode; title: string; meta: string; badge?: string }) {
  return <button className="context-item" type="button"><span className="context-item-icon">{icon}</span><span><strong>{title}</strong><small>{meta}</small></span>{badge && <em className={`mini-badge ${badge.toLowerCase()}`}>{badge}</em>}</button>;
}

function MyDashboard() {
  const [usageOpen, setUsageOpen] = useState<"chats" | "skills" | null>(null);
  const heatmap = useMemo(() => Array.from({ length: 371 }, (_, index) => {
    const signal = (index * 17 + index * index * 3) % 29;
    return signal > 23 ? 4 : signal > 18 ? 3 : signal > 13 ? 2 : signal > 8 ? 1 : 0;
  }), []);

  return (
    <main className="dashboard-page page-scroll">
      <PageHeading eyebrow="Personal performance" title="My Dashboard" subtitle="See how your work, Skills, and knowledge compound over time." />
      <section className="usage-card">
        <div className="usage-summary">
          <span className="section-label">Token Usage</span>
          <div className="total-metric"><small>Total</small><strong>15.2K</strong><em>+12% this month</em></div>
          <button className={usageOpen === "chats" ? "active" : ""} type="button" onClick={() => setUsageOpen(usageOpen === "chats" ? null : "chats")}><CircleIcon /><span>Chats</span><strong>10.4K</strong><span className="row-caret">⌄</span></button>
          <button className={usageOpen === "skills" ? "active" : ""} type="button" onClick={() => setUsageOpen(usageOpen === "skills" ? null : "skills")}><SquareIcon tone="violet" /><span>Skills</span><strong>4.8K</strong><span className="row-caret">⌄</span></button>
          {usageOpen && <UsageBreakdown type={usageOpen} />}
        </div>
        <div className="heatmap-wrap">
          <div className="heatmap-title"><div><strong>Daily activity</strong><span>Jul 2025 – Jul 2026</span></div><span className="live-label"><i /> Active</span></div>
          <div className="heatmap-scroll">
            <div className="month-labels"><span>Jul</span><span>Sep</span><span>Nov</span><span>Jan</span><span>Mar</span><span>May</span><span>Jul</span></div>
            <div className="heatmap-body"><div className="day-labels"><span>Mon</span><span>Wed</span><span>Fri</span></div><div className="heatmap-grid">{heatmap.map((level, index) => <span key={index} className={`level-${level}`} title={`${level ? level * 380 : 0} tokens on day ${index + 1}`} />)}</div></div>
          </div>
          <div className="heatmap-footer"><span>Token activity over the past year</span><span className="heatmap-legend">Less <i className="level-0" /><i className="level-1" /><i className="level-2" /><i className="level-3" /><i className="level-4" /> More</span></div>
        </div>
      </section>
      <section className="asset-grid">
        <AssetColumn title="Skills" count="12" items={["Financial Slide Maker", "Client Report Analyzer", "Data Storyteller", "Executive Summary Writer"]} icon="square" />
        <AssetColumn title="Knowledge" count="8" items={["Client Financial Context", "Presentation Preferences", "Market Positioning", "Northstar Brand Voice"]} icon="triangle" />
        <AssetColumn title="Sources" count="24" items={["Financial Report.docx", "Brand Guidelines.pdf", "Northstar Investor Brief", "Market Data Portal"]} icon="source" />
      </section>
    </main>
  );
}

function UsageBreakdown({ type }: { type: "chats" | "skills" }) {
  const rows = type === "chats" ? [["Finance review deck", "4.1K"], ["Q2 customer growth", "3.6K"], ["Client briefing", "2.7K"]] : [["Financial Slide Maker", "2.1K"], ["Report Analyzer", "1.6K"], ["Data Storyteller", "1.1K"]];
  return <div className="usage-breakdown"><p>Usage by {type === "chats" ? "Chat" : "Skill"}</p>{rows.map(([name, value]) => <div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>;
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return <header className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{action}</header>;
}

function AssetColumn({ title, count, items, icon }: { title: string; count: string; items: string[]; icon: "square" | "triangle" | "source" }) {
  return (
    <div className="asset-column">
      <div className="asset-heading"><h2>{title}</h2><span>{count}</span></div>
      <div>{items.map((item, index) => <button type="button" key={item}>{icon === "square" ? <SquareIcon tone="violet" /> : icon === "triangle" ? <TriangleIcon /> : item.includes(".") ? <DocumentIcon /> : <LinkIcon />}<span>{item}</span><em>↗</em></button>)}</div>
      <button className="view-all" type="button">View all {title.toLowerCase()} <span>→</span></button>
    </div>
  );
}

function TeamDashboard() {
  const [range, setRange] = useState("This Month");
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("All Teams");
  const [department, setDepartment] = useState("All Departments");
  const [knowledgeQuery, setKnowledgeQuery] = useState("");
  const [sourceQuery, setSourceQuery] = useState("");
  const [expandedKnowledge, setExpandedKnowledge] = useState<string[]>([]);
  const multiplier = { Today: 0.08, "This Week": 0.32, "This Month": 1, "This Year": 7.8 }[range] || 1;
  const filteredPeople = people.filter((person) => person.name.toLowerCase().includes(query.toLowerCase()) && (team === "All Teams" || person.team === team) && (department === "All Departments" || person.department === department));
  const totalTokens = filteredPeople.reduce((sum, person) => sum + person.tokens, 0) * multiplier;
  const totalSkills = Math.round(filteredPeople.reduce((sum, person) => sum + person.skills, 0) * Math.min(1, multiplier));

  return (
    <main className="team-page page-scroll">
      <PageHeading eyebrow="Organization overview" title="Team Dashboard" subtitle="Understand how your team is using Humanify and building reusable intelligence." action={<select className="range-select" value={range} onChange={(event) => setRange(event.target.value)}><option>Today</option><option>This Week</option><option>This Month</option><option>This Year</option></select>} />
      <div className="team-layout">
        <section className="team-usage-panel">
          <div className="team-metrics"><Metric label="Token Usage" value={formatTokens(Math.round(totalTokens))} accent="blue" /><Metric label="Skills Created" value={String(totalSkills)} accent="violet" /></div>
          <div className="people-controls"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people..." /><select value={team} onChange={(event) => setTeam(event.target.value)}><option>All Teams</option>{[...new Set(people.map((person) => person.team))].map((value) => <option key={value}>{value}</option>)}</select><select value={department} onChange={(event) => setDepartment(event.target.value)}><option>All Departments</option>{[...new Set(people.map((person) => person.department))].map((value) => <option key={value}>{value}</option>)}</select></div>
          <div className="people-table"><div className="table-head"><span>People</span><span>Token Usage</span><span>Skills Created</span></div>{filteredPeople.map((person) => <button className="person-row" type="button" key={person.name}><span className="person-cell"><InitialsAvatar initials={person.initials} small /><span><strong>{person.name}</strong><small>{person.team}</small></span></span><strong>{formatTokens(Math.round(person.tokens * multiplier))}</strong><strong>{Math.round(person.skills * Math.min(1, multiplier))}</strong></button>)}{filteredPeople.length === 0 && <div className="empty-row">No people match these filters.</div>}</div>
        </section>
        <section className="knowledge-panel side-panel"><PanelHeader title="Knowledge" value={knowledgeQuery} onChange={setKnowledgeQuery} placeholder="Search knowledge..." />{knowledgeGroups.map((group) => { const matching = group.items.filter((item) => item.toLowerCase().includes(knowledgeQuery.toLowerCase())); const expanded = expandedKnowledge.includes(group.title); const visible = expanded ? matching : matching.slice(0, 2); return <div className="knowledge-group" key={group.title}><h3>{group.title}</h3>{visible.map((item) => <button type="button" key={item}><TriangleIcon /><span>{item}</span></button>)}{matching.length > 2 && <button className="group-toggle" type="button" onClick={() => setExpandedKnowledge(expanded ? expandedKnowledge.filter((item) => item !== group.title) : [...expandedKnowledge, group.title])}><span>{expanded ? "Show less" : "•••"}</span></button>}</div>; })}</section>
        <section className="sources-panel side-panel"><PanelHeader title="Sources" value={sourceQuery} onChange={setSourceQuery} placeholder="Search sources..." /><SourceGroup title="Documents" query={sourceQuery} items={["Financial Report.docx", "Brand Guidelines.pdf", "Market Research.xlsx"]} document /><SourceGroup title="Web Links" query={sourceQuery} items={["Client Website", "Industry Report", "Market Data Portal"]} /></section>
      </div>
    </main>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent: string }) {
  return <div className={`metric-card ${accent}`}><span>{label}</span><small>Total</small><strong>{value}</strong><i /></div>;
}

function PanelHeader({ title, value, onChange, placeholder }: { title: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <div className="panel-header"><h2>{title}</h2><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></div>;
}

function SourceGroup({ title, query, items, document = false }: { title: string; query: string; items: string[]; document?: boolean }) {
  const filtered = items.filter((item) => item.toLowerCase().includes(query.toLowerCase()));
  return <div className="source-group"><h3>{title}</h3>{filtered.map((item) => <button type="button" key={item}>{document ? <DocumentIcon /> : <LinkIcon />}<span>{item}</span><em>↗</em></button>)}</div>;
}

function SkillHub() {
  const [mySkills, setMySkills] = useState(initialMySkills);
  const [expanded, setExpanded] = useState<Record<SkillGroup, boolean>>({ local: false, uploaded: false, downloaded: false });
  const [skillQuery, setSkillQuery] = useState("");
  const [team, setTeam] = useState("All Teams");
  const [department, setDepartment] = useState("All Departments");
  const [confirm, setConfirm] = useState<{ type: "publish" | "remove" | "unpublish"; group: SkillGroup; skill: SkillItem } | null>(null);
  const [detailSkill, setDetailSkill] = useState<SkillItem | null>(null);

  const performAction = () => {
    if (!confirm) return;
    const { type, group, skill } = confirm;
    if (type === "publish") {
      setMySkills((current) => ({ ...current, local: current.local.filter((item) => item.id !== skill.id), uploaded: [skill, ...current.uploaded] }));
    } else {
      setMySkills((current) => ({ ...current, [group]: current[group].filter((item) => item.id !== skill.id) }));
    }
    setConfirm(null);
  };

  const downloadSkill = (skill: SkillItem) => {
    if (mySkills.downloaded.some((item) => item.name === skill.name)) return;
    setMySkills((current) => ({ ...current, downloaded: [{ ...skill, id: Date.now() }, ...current.downloaded] }));
  };

  const filtered = organizationSkills.filter((skill) => skill.name.toLowerCase().includes(skillQuery.toLowerCase()) && (team === "All Teams" || skill.team === team) && (department === "All Departments" || skill.department === department));

  return (
    <main className="skill-hub-page page-scroll">
      <PageHeading eyebrow="Build once, reuse everywhere" title="Skill Hub" subtitle="Manage your Skills and discover proven workflows from across the organization." />
      <div className="skill-hub-layout">
        <section className="skill-library">
          <div className="section-title"><div><span className="eyebrow">Personal library</span><h2>My Skills</h2></div><span>{Object.values(mySkills).flat().length} total</span></div>
          <div className="my-skills-grid">{(["local", "uploaded", "downloaded"] as SkillGroup[]).map((group) => <MySkillGroup key={group} group={group} skills={mySkills[group]} expanded={expanded[group]} onToggle={() => setExpanded((current) => ({ ...current, [group]: !current[group] }))} onAction={setConfirm} />)}</div>
          <div className="organization-heading"><div><span className="eyebrow">Shared by your team</span><h2>Organization Skills</h2></div><span>{organizationSkills.length} available</span></div>
          <div className="skill-filters"><div className="select-row"><select value={team} onChange={(event) => setTeam(event.target.value)}><option>All Teams</option>{[...new Set(organizationSkills.map((skill) => skill.team))].map((value) => <option key={value}>{value}</option>)}</select><select value={department} onChange={(event) => setDepartment(event.target.value)}><option>All Departments</option>{[...new Set(organizationSkills.map((skill) => skill.department))].map((value) => <option key={value}>{value}</option>)}</select></div><input value={skillQuery} onChange={(event) => setSkillQuery(event.target.value)} placeholder="Search skills..." /></div>
          <div className="organization-list">{filtered.map((skill) => <button type="button" key={skill.id} onClick={() => setDetailSkill(skill)}><SquareIcon tone="violet" /><span><strong>{skill.name}</strong><small>{skill.team} · {skill.department}</small></span><span className="creator"><InitialsAvatar initials={(skill.creator || "").slice(0, 2).toUpperCase()} small />{skill.creator}</span></button>)}</div>
        </section>
        <aside className="activity-feed"><div className="activity-title"><span className="eyebrow">Latest from your team</span><h2>Recent Activity</h2></div><ActivityCard initials="SB" creator="Sebastian" skill={organizationSkills[0]} description="Creates executive-ready financial presentations from company reports." downloaded={mySkills.downloaded.some((item) => item.name === organizationSkills[0].name)} onDetails={() => setDetailSkill(organizationSkills[0])} onDownload={() => downloadSkill(organizationSkills[0])} /><ActivityCard initials="YR" creator="Youran" skill={organizationSkills[2]} description="Turns scattered market data into a clear, decision-ready research brief." downloaded={mySkills.downloaded.some((item) => item.name === organizationSkills[2].name)} onDetails={() => setDetailSkill(organizationSkills[2])} onDownload={() => downloadSkill(organizationSkills[2])} /></aside>
      </div>
      {confirm && <ConfirmationModal data={confirm} onCancel={() => setConfirm(null)} onConfirm={performAction} />}
      {detailSkill && <SkillDetailModal skill={detailSkill} onClose={() => setDetailSkill(null)} onDownload={() => { downloadSkill(detailSkill); setDetailSkill(null); }} downloaded={mySkills.downloaded.some((item) => item.name === detailSkill.name)} />}
    </main>
  );
}

function MySkillGroup({ group, skills, expanded, onToggle, onAction }: { group: SkillGroup; skills: SkillItem[]; expanded: boolean; onToggle: () => void; onAction: (data: { type: "publish" | "remove" | "unpublish"; group: SkillGroup; skill: SkillItem }) => void }) {
  const label = group[0].toUpperCase() + group.slice(1);
  const visible = expanded ? skills : skills.slice(0, 2);
  return <div className="my-skill-group"><div className="group-heading"><h3>{label}</h3><span>{skills.length}</span></div>{visible.map((skill) => <div className="my-skill-row" key={skill.id}><SquareIcon tone={group === "local" ? "neutral" : group === "uploaded" ? "violet" : "blue"} /><span title={skill.name}>{skill.name}</span><div className="skill-actions">{group === "local" && <IconButton label="Publish to Organization" onClick={() => onAction({ type: "publish", group, skill })}>↑</IconButton>}<IconButton label={group === "uploaded" ? "Unpublish Skill" : "Remove Skill"} onClick={() => onAction({ type: group === "uploaded" ? "unpublish" : "remove", group, skill })}>×</IconButton></div></div>)}{skills.length > 2 && <button className="skill-group-toggle" type="button" onClick={onToggle}>{expanded ? "Show less" : "•••"}</button>}</div>;
}

function ActivityCard({ initials, creator, skill, description, downloaded, onDetails, onDownload }: { initials: string; creator: string; skill: SkillItem; description: string; downloaded: boolean; onDetails: () => void; onDownload: () => void }) {
  return <article className="activity-card"><div className="activity-person"><InitialsAvatar initials={initials} /><p><strong>{creator}</strong> uploaded a new Skill.<small>2 hours ago</small></p></div><div className="activity-skill-card"><SquareIcon tone="violet" /><span><strong>{skill.name}</strong><p>{description}</p></span></div><div className="activity-actions"><button type="button" onClick={onDetails}>View Details <span>→</span></button><button className={downloaded ? "downloaded" : ""} type="button" onClick={onDownload} disabled={downloaded}>{downloaded ? "Downloaded" : "Download"} <span>{downloaded ? "✓" : "↓"}</span></button></div></article>;
}

function ConfirmationModal({ data, onCancel, onConfirm }: { data: { type: "publish" | "remove" | "unpublish"; skill: SkillItem }; onCancel: () => void; onConfirm: () => void }) {
  const copy = data.type === "publish" ? { title: "Publish Skill?", body: "This Skill will become available to everyone in your organization.", action: "Publish" } : data.type === "unpublish" ? { title: "Unpublish Skill?", body: "This Skill will no longer be available to other members of your organization.", action: "Unpublish" } : { title: "Remove Skill?", body: "Are you sure you want to remove this Skill from your library?", action: "Remove" };
  return <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onMouseDown={(event) => event.stopPropagation()}><span className="modal-icon">{data.type === "publish" ? "↑" : "!"}</span><h2 id="confirm-title">{copy.title}</h2><p><strong>{data.skill.name}</strong></p><p>{copy.body}</p><div className="modal-actions"><button className="secondary-action" type="button" onClick={onCancel}>Cancel</button><button className="primary-action" type="button" onClick={onConfirm}>{copy.action}</button></div></div></div>;
}

function SkillDetailModal({ skill, onClose, onDownload, downloaded }: { skill: SkillItem; onClose: () => void; onDownload: () => void; downloaded: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal skill-detail-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}><button className="modal-close" type="button" onClick={onClose} aria-label="Close">×</button><span className="eyebrow">Skill Details</span><SquareIcon tone="violet" /><h2>{skill.name}</h2><p>Transforms a repeatable team workflow into clear, reliable output with the right context and review steps built in.</p><div className="detail-meta"><span><small>Created by</small><strong>{skill.creator || "Yi Wu"}</strong></span><span><small>Team</small><strong>{skill.team || "Advisory"}</strong></span></div><button className="primary-action full-action" type="button" onClick={onDownload} disabled={downloaded}>{downloaded ? "Downloaded" : "Download Skill"}</button></div></div>;
}

function Toast({ message }: { message: string }) {
  return <div className="toast"><span>i</span>{message}</div>;
}

export function HumanifyApp() {
  const [page, setPage] = useState<Page>("home");
  const [role, setRole] = useState<Role>("employee");
  const [chatPrompt, setChatPrompt] = useState("Based on this financial report, create a presentation for today's meeting.");
  const [chatAttached, setChatAttached] = useState(true);
  const [scenarioId, setScenarioId] = useState<ScenarioId>("finance");
  const [demoKey, setDemoKey] = useState(0);
  const [demo, setDemo] = useState(true);
  const [toast, setToast] = useState("");

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };

  const navigate = (next: Page) => setPage(next);
  const startNewChat = () => { setChatPrompt(""); setChatAttached(false); setDemo(false); setDemoKey((value) => value + 1); setPage("home"); };
  const send = (prompt: string, attached: boolean) => { setScenarioId("finance"); setChatPrompt(prompt); setChatAttached(attached); setDemo(false); setDemoKey((value) => value + 1); setPage("chat"); };
  const runDemo = () => { setScenarioId("finance"); setChatPrompt(chatScenarios.finance.prompt); setChatAttached(true); setDemo(true); setDemoKey((value) => value + 1); setPage("chat"); };
  const openChat = (chat: string) => {
    const nextScenario = chatScenarioByTitle[chat] || "finance";
    const scenario = chatScenarios[nextScenario];
    setScenarioId(nextScenario);
    setChatPrompt(scenario.prompt);
    setChatAttached(Boolean(scenario.attachment));
    setDemo(false);
    setDemoKey((value) => value + 1);
    setPage("chat");
  };
  const changeRole = (next: Role) => { setRole(next); setPage(next === "employee" ? "my-dashboard" : "team-dashboard"); };
  return (
    <div className="app-shell">
      <Sidebar page={page} role={role} onNavigate={navigate} onNewChat={startNewChat} onRoleChange={changeRole} onSkillSelect={(skill) => notify(`${skill} is currently in development.`)} onChatSelect={openChat} />
      <div className="content-shell">
        {page === "home" && <MainPage onSend={send} onDemo={runDemo} onPlaceholder={(label) => notify(`${label} is ready for the next prototype phase.`)} />}
        {page === "chat" && <ChatPage key={demoKey} prompt={chatPrompt} demo={demo} attached={chatAttached} scenario={chatScenarios[scenarioId]} />}
        {page === "my-dashboard" && <MyDashboard />}
        {page === "team-dashboard" && <TeamDashboard />}
        {page === "skill-hub" && <SkillHub />}
      </div>
      {toast && <Toast message={toast} />}
    </div>
  );
}
