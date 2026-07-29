"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Page = "home" | "chat" | "review" | "my-dashboard" | "team-dashboard" | "skill-hub";
type Scope = "internal" | "client";
type User = { id: string; organizationId: string; email: string; name: string; role: "employee" | "admin" };
type Client = { id: string; name: string; description: string };
type Project = { id: string; client_id: string; name: string; description: string };
type Skill = {
  id: string; name: string; purpose: string; visibility: "personal" | "organization"; owner_id: string;
  creator: string; status: string; definition: Record<string, any>;
};
type Memory = {
  id: string; scope: "company" | "account" | "project"; category: string; statement: string;
  confidence: number; evidence: Record<string, string>; source_date?: string; status: string;
};
type UsageRow = { category: "chats" | "skills"; total: number; day: string };
type ConversationSummary = { id: string; title: string; scope: Scope; status: string; skill_id?: string; updated_at: string };
type Bootstrap = {
  user: User; clients: Client[]; projects: Project[]; conversations: ConversationSummary[]; skills: Skill[];
  memories: Memory[]; usage: UsageRow[]; people: Array<{ id: string; name: string; email: string; role: string; tokens: number; skills: number }>;
  liveModel: boolean;
};
type Message = { id: string; role: "user" | "assistant" | "system"; content: string; created_at: string };
type Source = { id: string; filename: string; content_type: string; bytes: number; status: string; error?: string };
type SkillDraft = {
  name: string; purpose: string; whenToUse: string[]; inputs: Array<{ name: string; type: string; required: boolean }>;
  clarificationQuestions: string[]; steps: string[]; contextRequirements: string[]; approvalPoints: string[];
  outputContract: string[]; qualityChecks: string[];
};
type MemoryDraft = {
  scope: "company" | "account" | "project"; category: string; statement: string;
  evidence: { type: string; id: string; locator: string; quote: string }; sourceDate?: string | null;
  confidence: number; supersedesId?: string | null;
};
type ReviewDraft = {
  id: string; skillRecommended: boolean; skillReason: string; skill: SkillDraft | null;
  memories: MemoryDraft[]; status: string;
};
type ConversationDetail = {
  conversation: Record<string, any>; messages: Message[]; sources: Source[]; review: ReviewDraft | null;
};

const financePrompt = "Review the attached quarterly financial report. Produce an executive analysis, identify material changes and risks, and create a slide-by-slide presentation outline for leadership.";

function api<T>(url: string, init?: RequestInit): Promise<T> {
  return fetch(url, {
    ...init,
    headers: init?.body instanceof FormData ? init.headers : { "Content-Type": "application/json", ...init?.headers },
  }).then(async (response) => {
    const payload = await response.json().catch(() => ({})) as Record<string, any>;
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
    return payload as T;
  });
}

function formatTokens(value: number) {
  if (value < 1000) return String(value);
  return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}K`;
}

function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

function InitialsAvatar({ name, small = false }: { name: string; small?: boolean }) {
  return <span className={`avatar ${small ? "avatar-small" : ""}`}>{initials(name)}</span>;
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

function IconButton({ label, children, onClick, disabled = false }: { label: string; children: React.ReactNode; onClick?: () => void; disabled?: boolean }) {
  return <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}>{children}</button>;
}

function Sidebar({ data, page, navigate, newTask, openConversation }: {
  data: Bootstrap; page: Page; navigate: (page: Page) => void; newTask: () => void; openConversation: (id: string) => void;
}) {
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [chatsOpen, setChatsOpen] = useState(false);
  const recentSkills = skillsOpen ? data.skills : data.skills.slice(0, 2);
  const recentChats = chatsOpen ? data.conversations : data.conversations.slice(0, 2);
  const dashboardPage: Page = data.user.role === "admin" ? "team-dashboard" : "my-dashboard";
  return (
    <aside className="sidebar">
      <div className="brand-row">
        <button className="wordmark" type="button" onClick={() => navigate("home")}>Humanify</button>
        <IconButton label="Start a new task" onClick={newTask}>+</IconButton>
      </div>
      <nav className="primary-nav" aria-label="Primary navigation">
        <button className={`nav-button ${page === dashboardPage || page === "my-dashboard" ? "active" : ""}`} type="button" onClick={() => navigate(dashboardPage)}>
          <span className="dashboard-glyph" aria-hidden="true">◔</span>Dashboard
        </button>
        <button className={`nav-button ${page === "skill-hub" ? "active" : ""}`} type="button" onClick={() => navigate("skill-hub")}>
          <span className="toolkit-glyph" aria-hidden="true">▣</span>Skill Hub
        </button>
      </nav>
      <section className="sidebar-section">
        <p>Skills</p>
        {recentSkills.map((skill) => <button type="button" key={skill.id} onClick={() => navigate("skill-hub")}><SquareIcon /><span>{skill.name}</span></button>)}
        {data.skills.length > 2 && <button className="section-more" type="button" onClick={() => setSkillsOpen(!skillsOpen)} aria-label={skillsOpen ? "Show fewer Skills" : "Show all Skills"}>•••</button>}
      </section>
      <section className="sidebar-section">
        <p>Chats</p>
        {recentChats.map((conversation) => <button type="button" key={conversation.id} onClick={() => openConversation(conversation.id)}><CircleIcon /><span>{conversation.title}</span></button>)}
        {data.conversations.length > 2 && <button className="section-more" type="button" onClick={() => setChatsOpen(!chatsOpen)} aria-label={chatsOpen ? "Show fewer Chats" : "Show all Chats"}>•••</button>}
      </section>
      <div className="profile-wrap">
        <div className="profile static-profile">
          <InitialsAvatar name={data.user.name} />
          <span><strong>{data.user.name}</strong><small>{data.user.role === "admin" ? "Admin Mode" : "Employee Mode"}</small></span>
        </div>
      </div>
    </aside>
  );
}

function Home({ data, startingSkill, onStart, onDemo }: {
  data: Bootstrap; startingSkill: Skill | null;
  onStart: (value: { scope: Scope; clientId?: string; projectId?: string; prompt: string; files: File[]; skillId?: string }) => Promise<void>;
  onDemo: () => Promise<void>;
}) {
  const [scope, setScope] = useState<Scope>("internal");
  const [clientId, setClientId] = useState(data.clients[0]?.id || "");
  const availableProjects = data.projects.filter((project) => project.client_id === clientId);
  const [projectId, setProjectId] = useState(availableProjects[0]?.id || "");
  const [prompt, setPrompt] = useState(startingSkill ? `Use ${startingSkill.name} to help me with this task.` : "");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!prompt.trim() || (scope === "client" && (!clientId || !projectId))) return;
    setBusy(true);
    try { await onStart({ scope, clientId, projectId, prompt, files, skillId: startingSkill?.id }); } finally { setBusy(false); }
  };
  return (
    <main className="main-page page-scroll">
      <div className="home-content">
        <div className="home-kicker"><span className="pulse-dot" /> Enterprise intelligence, made reusable</div>
        <h1>What should we work on?</h1>
        {startingSkill && <div className="active-skill-banner"><SquareIcon tone="violet" /><span><small>Using Skill</small><strong>{startingSkill.name}</strong></span></div>}
        <div className="scope-picker" role="group" aria-label="Work scope">
          <button className={scope === "internal" ? "active" : ""} type="button" onClick={() => setScope("internal")}><strong>Internal Work</strong><small>Company context</small></button>
          <button className={scope === "client" ? "active" : ""} type="button" onClick={() => setScope("client")}><strong>Client Work</strong><small>Account + project memory</small></button>
        </div>
        {scope === "client" && (
          <div className="scope-fields">
            <label>Client<select value={clientId} onChange={(event) => { const nextClientId = event.target.value; setClientId(nextClientId); setProjectId(data.projects.find((project) => project.client_id === nextClientId)?.id || ""); }}><option value="">Select client</option>{data.clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
            <label>Project<select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Select project</option>{availableProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
          </div>
        )}
        <div className="prompt-composer">
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Work with Humanify" aria-label="Message Humanify" />
          {files.length > 0 && <div className="attachment-list">{files.map((file) => <span className="attachment-chip" key={file.name}><DocumentIcon />{file.name}<button type="button" onClick={() => setFiles(files.filter((item) => item !== file))}>×</button></span>)}</div>}
          <div className="composer-actions">
            <label className="icon-button file-picker" title="Attach files">+<input type="file" multiple accept=".pdf,.docx,.xlsx,.csv,.txt,.md" onChange={(event) => setFiles(Array.from(event.target.files || []).slice(0, 5))} /></label>
            <IconButton label="Send message" disabled={busy || !prompt.trim()} onClick={submit}>{busy ? "…" : "↑"}</IconButton>
          </div>
        </div>
        <div className="quick-heading"><span>Quick Start</span><button className="demo-button" type="button" disabled={busy} onClick={onDemo}><span>▶</span> Run Demo</button></div>
        <div className="quick-grid">
          <QuickCard number="01" title="Create a Skill" description="Complete any useful task and let Humanify identify the reusable workflow." />
          <QuickCard number="02" title="Manage Client Knowledge" description="Review confirmed account and project memory with evidence and history." />
          <QuickCard number="03" title="Manage Company Knowledge" description="Build shared standards and context from internal work." />
        </div>
      </div>
    </main>
  );
}

function QuickCard({ number, title, description }: { number: string; title: string; description: string }) {
  return <div className="quick-card"><span className="quick-number">{number}</span><strong>{title}</strong><p>{description}</p><span className="card-arrow">↗</span></div>;
}

function Chat({ detail, data, loading, streamingText, onMessage, onFinish, reload }: {
  detail: ConversationDetail; data: Bootstrap; loading: boolean;
  streamingText: string;
  onMessage: (content: string) => Promise<void>; onFinish: () => Promise<void>; reload: () => Promise<void>;
}) {
  const [followUp, setFollowUp] = useState("");
  const client = data.clients.find((item) => item.id === detail.conversation.client_id);
  const project = data.projects.find((item) => item.id === detail.conversation.project_id);
  const memories = data.memories.filter((memory) =>
    detail.conversation.scope === "internal" ? memory.scope === "company" : memory.scope !== "company"
  ).slice(0, 8);
  const send = async () => {
    if (!followUp.trim()) return;
    const value = followUp;
    setFollowUp("");
    await onMessage(value);
  };
  return (
    <main className="chat-page">
      <section className="conversation">
        <div className="conversation-header">
          <div><span className="eyebrow">{detail.conversation.scope === "internal" ? "Internal Work" : `${client?.name || "Client"} · ${project?.name || "Project"}`}</span><h1>{detail.conversation.title}</h1></div>
          <span className={`status-pill ${detail.conversation.status !== "completed" ? "working" : ""}`}>{detail.conversation.status.replace("_", " ")}</span>
        </div>
        <div className="conversation-scroll">
          {detail.messages.length === 0 && <div className="empty-conversation"><AssistantMark /><h2>Start the conversation</h2><p>Humanify will use only the sources and knowledge you are authorized to access.</p></div>}
          {detail.messages.map((message) => message.role === "user"
            ? <div className="user-message" key={message.id}><div><p>{message.content}</p></div><InitialsAvatar name={data.user.name} /></div>
            : <div className="assistant-block" key={message.id}><AssistantMark /><div className="assistant-content markdown-output">{message.content}</div></div>
          )}
          {streamingText && <div className="assistant-block"><AssistantMark /><div className="assistant-content markdown-output">{streamingText}</div></div>}
          {loading && !streamingText && <div className="generation-line"><span className="spinner" /> Humanify is working...</div>}
          {detail.conversation.status === "review_pending" && <div className="success-message"><span>✓</span><div><strong>Your review is ready</strong><p>Confirm what Humanify should remember and reuse.</p></div></div>}
          {detail.conversation.status === "completed" && <div className="quiet-end">This task is complete. Its approved learning is now available for reuse.</div>}
        </div>
        {detail.conversation.status === "active" && (
          <div className="real-chat-composer">
            <textarea value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="Ask a follow-up..." aria-label="Follow-up message" />
            <button className="secondary-action" type="button" onClick={reload}>Refresh</button>
            <button className="secondary-action finish-action" type="button" disabled={loading || detail.messages.length < 2} onClick={onFinish}>Finish Task</button>
            <button className="primary-action send-followup" type="button" disabled={loading || !followUp.trim()} onClick={send}>Send</button>
          </div>
        )}
      </section>
      <aside className="context-panel">
        <ContextSection title="Sources" count={detail.sources.length}>
          {detail.sources.map((source) => <ContextItem key={source.id} icon={<DocumentIcon />} title={source.filename} meta={source.status === "failed" ? source.error || "Failed" : `${formatBytes(source.bytes)} · Ready`} />)}
        </ContextSection>
        <ContextSection title="Skills" count={detail.conversation.skill_id ? 1 : 0}>
          {detail.conversation.skill_id
            ? <ContextItem icon={<SquareIcon tone="blue" />} title={data.skills.find((item) => item.id === detail.conversation.skill_id)?.name || "Active Skill"} meta="Used Skill" badge="Used" />
            : <p className="context-empty">No Skill used</p>}
        </ContextSection>
        <ContextSection title="Knowledge" count={memories.length}>
          {memories.map((memory) => <ContextItem key={memory.id} icon={<TriangleIcon />} title={memory.statement} meta={`${memory.scope} · ${memory.category}`} />)}
        </ContextSection>
      </aside>
    </main>
  );
}

function Review({ detail, saving, onSave }: { detail: ConversationDetail; saving: boolean; onSave: (draft: ReviewDraft, decisions: { skill: boolean; memories: boolean[] }) => Promise<void> }) {
  const [draft, setDraft] = useState<ReviewDraft>(() => structuredClone(detail.review!));
  const [skillApproved, setSkillApproved] = useState(Boolean(draft.skillRecommended && draft.skill));
  const [memoryApproved, setMemoryApproved] = useState(draft.memories.map(() => true));
  const updateMemory = (index: number, patch: Partial<MemoryDraft>) => setDraft((current) => ({
    ...current,
    memories: current.memories.map((memory, itemIndex) => itemIndex === index ? { ...memory, ...patch } : memory),
  }));
  return (
    <main className="review-page page-scroll">
      <div className="review-shell">
        <PageHeading eyebrow="Task reflection" title="Review What Humanify Learned" subtitle="Nothing becomes reusable knowledge until you approve it." />
        <section className="review-card">
          <div className="review-card-heading">
            <span><SquareIcon tone="violet" /><strong>Skill draft</strong></span>
            <label className="approval-toggle"><input type="checkbox" checked={skillApproved} disabled={!draft.skill} onChange={(event) => setSkillApproved(event.target.checked)} />Approve Skill</label>
          </div>
          <p className="review-reason">{draft.skillReason}</p>
          {draft.skill ? (
            <div className={`draft-editor ${!skillApproved ? "rejected" : ""}`}>
              <label>Name<input value={draft.skill.name} onChange={(event) => setDraft({ ...draft, skill: { ...draft.skill!, name: event.target.value } })} /></label>
              <label>Purpose<textarea value={draft.skill.purpose} onChange={(event) => setDraft({ ...draft, skill: { ...draft.skill!, purpose: event.target.value } })} /></label>
              <DraftList title="Workflow" items={draft.skill.steps} />
              <DraftList title="Quality checks" items={draft.skill.qualityChecks} />
              <p className="privacy-note">Client names, facts, and source content are removed before this Skill is saved or exported.</p>
            </div>
          ) : <div className="empty-review">No reusable workflow was identified.</div>}
        </section>
        <section className="review-card">
          <div className="review-card-heading"><span><TriangleIcon /><strong>Memory candidates</strong></span><small>{draft.memories.length} found</small></div>
          {draft.memories.length === 0 && <div className="empty-review">No durable, evidence-backed memory was identified.</div>}
          <div className="memory-draft-list">
            {draft.memories.map((memory, index) => (
              <article className={`memory-draft ${!memoryApproved[index] ? "rejected" : ""}`} key={`${memory.statement}-${index}`}>
                <div className="memory-controls">
                  <label><input type="checkbox" checked={memoryApproved[index]} onChange={(event) => setMemoryApproved(memoryApproved.map((value, itemIndex) => itemIndex === index ? event.target.checked : value))} />Approve</label>
                  <select value={memory.scope} onChange={(event) => updateMemory(index, { scope: event.target.value as MemoryDraft["scope"] })}>
                    {detail.conversation.scope === "internal" ? <option value="company">Company</option> : <><option value="account">Account</option><option value="project">Project</option></>}
                  </select>
                  <input value={memory.category} aria-label="Memory category" onChange={(event) => updateMemory(index, { category: event.target.value })} />
                  <span>{memory.confidence}% confidence</span>
                </div>
                <textarea value={memory.statement} onChange={(event) => updateMemory(index, { statement: event.target.value })} />
                <details><summary>View evidence</summary><p><strong>{memory.evidence.locator}</strong></p><blockquote>{memory.evidence.quote}</blockquote></details>
              </article>
            ))}
          </div>
        </section>
        <div className="review-actions"><button className="primary-action" type="button" disabled={saving} onClick={() => onSave(draft, { skill: skillApproved, memories: memoryApproved })}>{saving ? "Saving…" : "Confirm and complete task"}</button></div>
      </div>
    </main>
  );
}

function DraftList({ title, items }: { title: string; items: string[] }) {
  return <div className="draft-list"><strong>{title}</strong><ol>{items.map((item) => <li key={item}>{item}</li>)}</ol></div>;
}

function ContextSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <section className="context-section"><div className="context-heading"><h2>{title}</h2><span>{count}</span></div><div className="context-items">{children}</div></section>;
}

function ContextItem({ icon, title, meta, badge }: { icon: React.ReactNode; title: string; meta: string; badge?: string }) {
  return <div className="context-item"><span className="context-item-icon">{icon}</span><span><strong>{title}</strong><small>{meta}</small></span>{badge && <em className={`mini-badge ${badge.toLowerCase()}`}>{badge}</em>}</div>;
}

function AssistantMark() {
  return <span className="assistant-mark" aria-label="Humanify">H</span>;
}

function Dashboard({ data }: { data: Bootstrap }) {
  const [usageOpen, setUsageOpen] = useState<"chats" | "skills" | null>(null);
  const totals = useMemo(() => data.usage.reduce((result, row) => ({ ...result, [row.category]: (result[row.category] || 0) + Number(row.total) }), { chats: 0, skills: 0 } as Record<string, number>), [data.usage]);
  const total = totals.chats + totals.skills;
  const days = useMemo(() => {
    const map = new Map(data.usage.map((row) => [row.day, Number(row.total)]));
    return Array.from({ length: 371 }, (_, index) => {
      const date = new Date(); date.setDate(date.getDate() - (370 - index));
      const key = date.toISOString().slice(0, 10);
      const value = map.get(key) || 0;
      return { key, value, level: value === 0 ? 0 : Math.min(4, Math.ceil(Math.log10(value + 1))) };
    });
  }, [data.usage]);
  return (
    <main className="dashboard-page page-scroll">
      <PageHeading eyebrow="Personal performance" title="My Dashboard" subtitle="See how your work, Skills, and knowledge compound over time." />
      <section className="usage-card">
        <div className="usage-summary">
          <span className="section-label">Token Usage</span><small>Total</small><strong className="usage-total">{formatTokens(total)}</strong>
          <button className={usageOpen === "chats" ? "active" : ""} type="button" onClick={() => setUsageOpen(usageOpen === "chats" ? null : "chats")}><CircleIcon /><span>Chats</span><strong>{formatTokens(totals.chats)}</strong><span>⌄</span></button>
          <button className={usageOpen === "skills" ? "active" : ""} type="button" onClick={() => setUsageOpen(usageOpen === "skills" ? null : "skills")}><SquareIcon tone="violet" /><span>Skills</span><strong>{formatTokens(totals.skills)}</strong><span>⌄</span></button>
          {usageOpen && <div className="usage-breakdown"><p>Usage by day</p>{data.usage.filter((row) => row.category === usageOpen).slice(-6).map((row) => <div key={`${row.day}-${row.category}`}><span>{row.day}</span><strong>{formatTokens(Number(row.total))}</strong></div>)}</div>}
        </div>
        <div className="heatmap"><div className="heatmap-grid">{days.map((day) => <span key={day.key} className={`level-${day.level}`} title={`${formatTokens(day.value)} tokens on ${day.key}`} />)}</div><div className="heatmap-footer"><span>Token activity over the past year</span><span>Less&nbsp; ■ ■ ■ ■ ■ &nbsp;More</span></div></div>
      </section>
      <div className="asset-columns">
        <AssetColumn title="Skills" items={data.skills.filter((skill) => skill.owner_id === data.user.id).map((skill) => skill.name)} icon="square" />
        <AssetColumn title="Knowledge" items={data.memories.map((memory) => memory.statement)} icon="triangle" />
        <AssetColumn title="Sources" items={data.conversations.map((conversation) => conversation.title)} icon="source" />
      </div>
    </main>
  );
}

function TeamDashboard({ data, refresh }: { data: Bootstrap; refresh: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"employee" | "admin">("employee");
  const [clientName, setClientName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [notice, setNotice] = useState("");
  const totalTokens = data.people.reduce((sum, person) => sum + Number(person.tokens), 0);
  const totalSkills = data.people.reduce((sum, person) => sum + Number(person.skills), 0);
  const invite = async () => {
    await api("/api/admin/invites", { method: "POST", body: JSON.stringify({ email, role }) });
    setEmail(""); setNotice("Invitation added. Share the Humanify URL with this person.");
  };
  const createClient = async () => {
    await api("/api/admin/clients", { method: "POST", body: JSON.stringify({ clientName, projectName }) });
    setClientName(""); setProjectName(""); setNotice("Client and first project created."); await refresh();
  };
  return (
    <main className="team-page page-scroll">
      <PageHeading eyebrow="Organization overview" title="Team Dashboard" subtitle="Support adoption without turning work into surveillance." />
      {notice && <div className="inline-notice">{notice}</div>}
      <div className="team-layout">
        <section className="team-usage-panel">
          <div className="team-metrics"><Metric label="Token Usage" value={formatTokens(totalTokens)} /><Metric label="Skills Created" value={String(totalSkills)} /></div>
          <div className="people-table"><div className="table-head"><span>People</span><span>Token Usage</span><span>Skills Created</span></div>{data.people.map((person) => <div className="person-row" key={person.id}><span className="person-cell"><InitialsAvatar name={person.name} small /><span><strong>{person.name}</strong><small>{person.role}</small></span></span><strong>{formatTokens(Number(person.tokens))}</strong><strong>{person.skills}</strong></div>)}</div>
          <div className="admin-tools">
            <div><span className="eyebrow">Invite teammate</span><div className="admin-form"><input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /><select value={role} onChange={(event) => setRole(event.target.value as typeof role)}><option value="employee">Employee</option><option value="admin">Admin</option></select><button type="button" onClick={invite}>Add invite</button></div></div>
            <div><span className="eyebrow">Create client workspace</span><div className="admin-form"><input value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Client name" /><input value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="First project" /><button type="button" onClick={createClient}>Create</button></div></div>
          </div>
        </section>
        <section className="knowledge-panel side-panel"><div className="panel-header"><h2>Knowledge</h2></div><div className="knowledge-group"><h3>Company Knowledge</h3>{data.memories.filter((memory) => memory.scope === "company").map((memory) => <div className="knowledge-row" key={memory.id}><TriangleIcon /><span>{memory.statement}</span></div>)}</div>{data.clients.map((client) => <div className="knowledge-group" key={client.id}><h3>{client.name}</h3>{data.memories.filter((memory) => memory.scope !== "company").slice(0, 3).map((memory) => <div className="knowledge-row" key={`${client.id}-${memory.id}`}><TriangleIcon /><span>{memory.statement}</span></div>)}</div>)}</section>
        <section className="sources-panel side-panel"><div className="panel-header"><h2>Clients & projects</h2></div>{data.clients.map((client) => <div className="source-group" key={client.id}><h3>{client.name}</h3>{data.projects.filter((project) => project.client_id === client.id).map((project) => <div className="knowledge-row" key={project.id}><CircleIcon /><span>{project.name}</span></div>)}</div>)}</section>
      </div>
    </main>
  );
}

function SkillHub({ data, refresh, onUseSkill }: { data: Bootstrap; refresh: () => Promise<void>; onUseSkill: (skill: Skill) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Skill | null>(null);
  const filtered = data.skills.filter((skill) => skill.name.toLowerCase().includes(query.toLowerCase()));
  const action = async (skill: Skill, value: "publish" | "unpublish") => {
    await api(`/api/skills/${skill.id}`, { method: "POST", body: JSON.stringify({ action: value }) }); await refresh();
  };
  return (
    <main className="skill-hub-page page-scroll">
      <PageHeading eyebrow="Build once, reuse everywhere" title="Skill Hub" subtitle="Manage your Skills and discover proven workflows from across the organization." />
      <div className="skill-hub-layout">
        <section className="skill-library">
          <div className="section-title"><div><span className="eyebrow">Reusable capability</span><h2>Skills</h2></div><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search skills..." /></div>
          <div className="organization-list">{filtered.map((skill) => <button type="button" key={skill.id} onClick={() => setSelected(skill)}><SquareIcon tone={skill.visibility === "organization" ? "violet" : "neutral"} /><span><strong>{skill.name}</strong><small>{skill.visibility === "organization" ? "Organization Skill" : "Personal Skill"} · {skill.creator}</small></span><span className="creator">{skill.purpose.slice(0, 80)}</span></button>)}{filtered.length === 0 && <div className="empty-row">Complete a useful task to create the first Skill.</div>}</div>
        </section>
        <aside className="activity-feed"><div className="activity-title"><span className="eyebrow">How reuse works</span><h2>One workflow, new context</h2></div><p className="skill-hub-explainer">A Skill stores the general method—not client facts. When you use it, Humanify loads only the knowledge you are authorized to access for the new task.</p></aside>
      </div>
      {selected && <div className="modal-backdrop" onMouseDown={() => setSelected(null)}><div className="modal skill-detail-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}><button className="modal-close" type="button" onClick={() => setSelected(null)}>×</button><SquareIcon tone="violet" /><h2>{selected.name}</h2><p>{selected.purpose}</p><div className="detail-meta"><span><small>Created by</small><strong>{selected.creator}</strong></span><span><small>Visibility</small><strong>{selected.visibility}</strong></span></div><div className="modal-actions"><button className="primary-action" type="button" onClick={() => onUseSkill(selected)}>Use Skill</button><a className="secondary-action link-action" href={`/api/skills/${selected.id}`}>Export SKILL.md</a>{selected.owner_id === data.user.id && <button className="secondary-action" type="button" onClick={() => action(selected, selected.visibility === "organization" ? "unpublish" : "publish")}>{selected.visibility === "organization" ? "Unpublish" : "Publish"}</button>}</div></div></div>}
    </main>
  );
}

function PageHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <header className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></header>;
}

function AssetColumn({ title, items, icon }: { title: string; items: string[]; icon: "square" | "triangle" | "source" }) {
  return <section className="asset-column"><div className="asset-heading"><h2>{title}</h2><span>{items.length}</span></div>{items.slice(0, 8).map((item, index) => <div className="asset-row" key={`${item}-${index}`}>{icon === "square" ? <SquareIcon /> : icon === "triangle" ? <TriangleIcon /> : <DocumentIcon />}<span>{item}</span></div>)}</section>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metric"><span>{label}</span><small>Total</small><strong>{value}</strong></div>;
}

function formatBytes(value: number) {
  return value > 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(value / 1024))} KB`;
}

function SignIn({ message }: { message?: string }) {
  return <main className="signin-page"><div className="signin-card"><span className="assistant-mark">H</span><h1>Welcome to Humanify</h1><p>{message || "Use your invited Google account to continue."}</p><a className="primary-action link-action" href="/api/auth/google/start">Continue with Google</a></div></main>;
}

export function HumanifyApp() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [page, setPage] = useState<Page>("home");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [startingSkill, setStartingSkill] = useState<Skill | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState("");
  const [streamingText, setStreamingText] = useState("");

  const refresh = useCallback(async () => {
    try {
      const next = await api<Bootstrap>("/api/bootstrap");
      setData(next); setAuthError(""); setError("");
    } catch (nextError) {
      const message = (nextError as Error).message;
      if (/auth/i.test(message)) setAuthError(message); else setError(message);
    }
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    const next = await api<ConversationDetail>(`/api/conversations/${id}`);
    setConversationId(id); setDetail(next);
    setPage(next.conversation.status === "review_pending" ? "review" : "chat");
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const startTask = async (value: { scope: Scope; clientId?: string; projectId?: string; prompt: string; files: File[]; skillId?: string }) => {
    setBusy(true); setError("");
    try {
      const created = await api<{ id: string }>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ ...value, title: value.prompt.slice(0, 72) }),
      });
      if (value.files.length) {
        const form = new FormData(); value.files.forEach((file) => form.append("files", file));
        await api(`/api/conversations/${created.id}/sources`, { method: "POST", body: form });
      }
      await sendMessageRequest(created.id, value.prompt);
      setStartingSkill(null); await refresh(); await loadConversation(created.id);
    } catch (nextError) { setError((nextError as Error).message); throw nextError; } finally { setBusy(false); }
  };

  const runDemo = async () => {
    if (!data) return;
    const northstar = data.clients.find((client) => client.name === "Northstar Capital") || data.clients[0];
    const project = data.projects.find((item) => item.client_id === northstar?.id);
    if (!northstar || !project) { setError("An Admin must create a client and project before running the client demo."); return; }
    const files: File[] = [];
    for (const path of ["/demo/northstar-quarterly-report.pdf", "/demo/northstar-financials.xlsx"]) {
      const response = await fetch(path);
      if (response.ok) files.push(new File([await response.blob()], path.split("/").pop()!, { type: response.headers.get("content-type") || "" }));
    }
    await startTask({ scope: "client", clientId: northstar.id, projectId: project.id, prompt: financePrompt, files });
  };

  const message = async (content: string) => {
    if (!conversationId) return; setBusy(true);
    try { await sendMessageRequest(conversationId, content, setStreamingText); await loadConversation(conversationId); await refresh(); }
    catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  const finish = async () => {
    if (!conversationId) return; setBusy(true);
    try { await api(`/api/conversations/${conversationId}/finish`, { method: "POST" }); await loadConversation(conversationId); await refresh(); }
    catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  const saveReview = async (draft: ReviewDraft, decisions: { skill: boolean; memories: boolean[] }) => {
    if (!conversationId) return; setBusy(true);
    try {
      await api(`/api/conversations/${conversationId}/review`, {
        method: "POST",
        body: JSON.stringify({
          draftId: draft.id,
          skill: { decision: decisions.skill ? "approve" : "reject", value: draft.skill },
          memories: draft.memories.map((memory, index) => ({ decision: decisions.memories[index] ? "approve" : "reject", value: memory })),
        }),
      });
      await refresh(); await loadConversation(conversationId); setPage("chat");
    } catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  if (authError) return <SignIn message={authError} />;
  if (!data) return <main className="loading-page"><span className="spinner" /><p>{error || "Opening Humanify..."}</p></main>;
  return (
    <div className="app-shell">
      <Sidebar data={data} page={page} navigate={setPage} newTask={() => { setStartingSkill(null); setPage("home"); }} openConversation={loadConversation} />
      <div className="content-shell">
        {error && <div className="global-error"><span>!</span>{error}<button type="button" onClick={() => setError("")}>×</button></div>}
        {page === "home" && <Home data={data} startingSkill={startingSkill} onStart={startTask} onDemo={runDemo} />}
        {page === "chat" && detail && <Chat detail={detail} data={data} loading={busy} streamingText={streamingText} onMessage={message} onFinish={finish} reload={() => loadConversation(detail.conversation.id)} />}
        {page === "review" && detail?.review && <Review detail={detail} saving={busy} onSave={saveReview} />}
        {page === "my-dashboard" && <Dashboard data={data} />}
        {page === "team-dashboard" && data.user.role === "admin" && <TeamDashboard data={data} refresh={refresh} />}
        {page === "skill-hub" && <SkillHub data={data} refresh={refresh} onUseSkill={(skill) => { setStartingSkill(skill); setPage("home"); }} />}
      </div>
    </div>
  );
}

async function sendMessageRequest(conversationId: string, content: string, onDelta?: (value: string) => void) {
  const response = await fetch(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as Record<string, string>;
    throw new Error(payload.error || `Request failed (${response.status}).`);
  }
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let accumulated = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    accumulated += decoder.decode(value, { stream: true });
    onDelta?.(accumulated);
  }
  onDelta?.("");
}
