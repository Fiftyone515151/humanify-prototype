"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CLARIFICATION_PREFIX, DECK_PREFIX } from "../lib/message-kinds";
import { ProductTour } from "./tour";

type Page = "home" | "chat" | "review" | "my-dashboard" | "team-dashboard" | "skill-hub" | "knowledge";
type Scope = "internal" | "client";
type KnowledgeView = "client" | "company";
type User = { id: string; organizationId: string; email: string; name: string; role: "employee" | "admin" };
type Client = { id: string; name: string; description: string };
type Project = { id: string; client_id: string; name: string; description: string };
type Skill = {
  id: string; name: string; purpose: string; visibility: "personal" | "organization"; owner_id: string;
  creator: string; status: string; lifecycle?: string; definition: Record<string, any>;
};
type Memory = {
  id: string; scope: "company" | "account" | "project"; category: string; statement: string;
  client_id?: string | null; project_id?: string | null;
  confidence: number; evidence: Record<string, string>; source_date?: string; status: string;
};
type UsageRow = { category: "chats" | "skills"; total: number; day: string };
type ConversationSummary = { id: string; title: string; scope: Scope; status: string; skill_id?: string; updated_at: string; first_prompt?: string | null };
type Bootstrap = {
  user: User; clients: Client[]; projects: Project[]; conversations: ConversationSummary[]; skills: Skill[];
  memories: Memory[]; usage: UsageRow[]; people: Array<{ id: string; name: string; email: string; role: string; tokens: number; skills: number }>;
  liveModel: boolean;
  csrfToken: string;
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
type Clarification = {
  summary: string;
  questions: Array<{
    id: string;
    question: string;
    options: Array<{ id: string; label: string; description?: string }>;
  }>;
};
type AuthView = "checking" | "landing" | "learn" | "login" | "register";
type LearnSection = "problem" | "solution" | "future";

class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function parseClarification(content?: string): Clarification | null {
  if (!content?.startsWith(CLARIFICATION_PREFIX)) return null;
  try {
    const value = JSON.parse(content.slice(CLARIFICATION_PREFIX.length)) as Clarification;
    return value.questions?.length ? value : null;
  } catch {
    return null;
  }
}

function parseDeck(content?: string): { deckId: string; title: string; slideCount: number } | null {
  if (!content?.startsWith(DECK_PREFIX)) return null;
  try { return JSON.parse(content.slice(DECK_PREFIX.length)); } catch { return null; }
}

let csrfToken = "";

function api<T>(url: string, init?: RequestInit): Promise<T> {
  return fetch(url, {
    ...init,
    headers: init?.body instanceof FormData
      ? { ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}), ...init.headers }
      : { "Content-Type": "application/json", ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}), ...init?.headers },
  }).then(async (response) => {
    const payload = await response.json().catch(() => ({})) as Record<string, any>;
    if (!response.ok) throw new ApiError(payload.error || `Request failed (${response.status}).`, response.status);
    if (typeof payload.csrfToken === "string") csrfToken = payload.csrfToken;
    return payload as T;
  });
}

function formatTokens(value: number) {
  if (value < 1000) return String(value);
  return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}K`;
}

function firstSentence(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  const sentence = (clean.match(/^.*?[.!?。！？]/)?.[0] || clean).replace(/[.。]$/, "").trim();
  return sentence.length > 64 ? `${sentence.slice(0, 64).trimEnd()}…` : sentence;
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

function Sidebar({ data, page, navigate, newTask, openConversation, signOut }: {
  data: Bootstrap; page: Page; navigate: (page: Page) => void; newTask: () => void; openConversation: (id: string) => void;
  signOut: () => Promise<void>;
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
        <button className={`nav-button ${page === dashboardPage || page === "my-dashboard" ? "active" : ""}`} type="button" data-tour="nav-dashboard" onClick={() => navigate(dashboardPage)}>
          <span className="dashboard-glyph" aria-hidden="true">◔</span>Dashboard
        </button>
        <button className={`nav-button ${page === "skill-hub" ? "active" : ""}`} type="button" data-tour="nav-skill-hub" onClick={() => navigate("skill-hub")}>
          <span className="toolkit-glyph" aria-hidden="true">▣</span>Skill Hub
        </button>
      </nav>
      <section className="sidebar-section">
        <h2>Skills</h2>
        <div className="sidebar-items">
          {recentSkills.map((skill) => <button type="button" key={skill.id} onClick={() => navigate("skill-hub")}><SquareIcon /><span>{skill.name}</span></button>)}
          {data.skills.length > 2 && <button className="ellipsis-row" type="button" onClick={() => setSkillsOpen(!skillsOpen)} aria-label={skillsOpen ? "Show fewer Skills" : "Show all Skills"}><SquareIcon /><span>•••</span></button>}
        </div>
      </section>
      <section className="sidebar-section">
        <h2>Chats</h2>
        <div className="sidebar-items">
          {recentChats.map((conversation) => <button type="button" key={conversation.id} title={conversation.first_prompt || conversation.title} onClick={() => openConversation(conversation.id)}><CircleIcon /><span>{firstSentence(conversation.first_prompt || conversation.title)}</span></button>)}
          {data.conversations.length > 2 && <button className="ellipsis-row" type="button" onClick={() => setChatsOpen(!chatsOpen)} aria-label={chatsOpen ? "Show fewer Chats" : "Show all Chats"}><CircleIcon /><span>•••</span></button>}
        </div>
      </section>
      <div className="profile-wrap">
        <div className="profile static-profile">
          <InitialsAvatar name={data.user.name} />
          <span><strong>{data.user.name}</strong><small>{data.user.role === "admin" ? "Admin Mode" : "Employee Mode"}</small></span>
          <button className="sign-out-button" type="button" onClick={signOut}>Sign out</button>
        </div>
      </div>
    </aside>
  );
}

function Home({ data, startingSkill, initialPrompt, onStart, onCreateSkill, onManageKnowledge, onReplayTour }: {
  data: Bootstrap; startingSkill: Skill | null; initialPrompt?: string;
  onStart: (value: { scope: Scope; clientId?: string; projectId?: string; prompt: string; files: File[]; skillId?: string }) => Promise<void>;
  onCreateSkill: () => void;
  onManageKnowledge: (view: KnowledgeView) => void;
  onReplayTour: () => void;
}) {
  const [scope, setScope] = useState<Scope>("internal");
  const [clientId, setClientId] = useState(data.clients[0]?.id || "");
  const availableProjects = data.projects.filter((project) => project.client_id === clientId);
  const [projectId, setProjectId] = useState(availableProjects[0]?.id || "");
  const [prompt, setPrompt] = useState(initialPrompt || (startingSkill ? `Use ${startingSkill.name} to help me with this task.` : ""));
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
        <h1>Turn your task into a reusable Skill.</h1>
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
        <div className="prompt-composer" data-tour="composer">
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Work with Humanify" aria-label="Message Humanify" />
          {files.length > 0 && <div className="attachment-list">{files.map((file) => <span className="attachment-chip" key={file.name}><DocumentIcon />{file.name}<button type="button" onClick={() => setFiles(files.filter((item) => item !== file))}>×</button></span>)}</div>}
          <div className="composer-actions">
            <label className="icon-button file-picker" title="Attach files">+<input type="file" multiple accept=".pdf,.docx,.xlsx,.csv,.txt,.md" onChange={(event) => setFiles(Array.from(event.target.files || []).slice(0, 5))} /></label>
            <IconButton label="Send message" disabled={busy || !prompt.trim()} onClick={submit}>{busy ? "…" : "↑"}</IconButton>
          </div>
        </div>
        <button className="tour-replay-button" type="button" onClick={onReplayTour}><span className="pulse-dot" />New here? Take the guided tour</button>
        <div className="quick-heading"><span>Quick Start</span></div>
        <div className="quick-grid">
          <QuickCard number="01" title="Create a Skill" description="Complete any useful task and let Humanify identify the reusable workflow." onClick={onCreateSkill} />
          <QuickCard number="02" title="Manage Client Knowledge" description="Review confirmed account and project memory with evidence and history." onClick={() => onManageKnowledge("client")} />
          <QuickCard number="03" title="Manage Company Knowledge" description="Build shared standards and context from internal work." onClick={() => onManageKnowledge("company")} />
        </div>
      </div>
    </main>
  );
}

function QuickCard({ number, title, description, onClick }: { number: string; title: string; description: string; onClick: () => void }) {
  return <button className="quick-card" type="button" onClick={onClick}><span className="quick-number">{number}</span><strong>{title}</strong><p>{description}</p><span className="card-arrow" aria-hidden="true">↗</span></button>;
}

function MarkdownContent({ content }: { content: string }) {
  return (
    <div className="markdown-output">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}

function ClarificationCard({ clarification, disabled, onSubmit }: {
  clarification: Clarification;
  disabled: boolean;
  onSubmit: (content: string) => Promise<void>;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const ready = clarification.questions.every((question) => {
    const answer = answers[question.id];
    return Boolean(answer && (answer !== "other" || customAnswers[question.id]?.trim()));
  });
  const submit = async () => {
    if (!ready || disabled) return;
    const lines = clarification.questions.map((question) => {
      const selected = answers[question.id];
      const answer = selected === "other"
        ? customAnswers[question.id].trim()
        : question.options.find((option) => option.id === selected)?.label || selected;
      return `- ${question.question}: ${answer}`;
    });
    await onSubmit(`Clarification answers:\n${lines.join("\n")}`);
  };

  return (
    <div className="clarification-card">
      <div className="clarification-heading">
        <span>Clarify task</span>
        <h2>A few choices before I begin</h2>
        <p>{clarification.summary}</p>
      </div>
      <div className="clarification-questions">
        {clarification.questions.map((question, index) => (
          <fieldset key={question.id} disabled={disabled}>
            <legend><span>{index + 1}</span>{question.question}</legend>
            <div className="clarification-options">
              {question.options.map((option) => (
                <button
                  className={answers[question.id] === option.id ? "selected" : ""}
                  type="button"
                  key={option.id}
                  onClick={() => setAnswers({ ...answers, [question.id]: option.id })}
                >
                  <strong>{option.label}</strong>
                  {option.description && <small>{option.description}</small>}
                  <i>{answers[question.id] === option.id ? "✓" : ""}</i>
                </button>
              ))}
              <button
                className={answers[question.id] === "other" ? "selected" : ""}
                type="button"
                onClick={() => setAnswers({ ...answers, [question.id]: "other" })}
              >
                <strong>Something else</strong>
                <small>Add your own direction.</small>
                <i>{answers[question.id] === "other" ? "✓" : ""}</i>
              </button>
            </div>
            {answers[question.id] === "other" && (
              <input
                value={customAnswers[question.id] || ""}
                onChange={(event) => setCustomAnswers({ ...customAnswers, [question.id]: event.target.value })}
                placeholder="Type your answer"
                aria-label={`Custom answer for ${question.question}`}
              />
            )}
          </fieldset>
        ))}
      </div>
      <div className="clarification-footer">
        <span>{Object.keys(answers).length} of {clarification.questions.length} answered</span>
        <button className="primary-action" type="button" disabled={!ready || disabled} onClick={submit}>
          {disabled ? "Starting…" : "Start task"}
        </button>
      </div>
    </div>
  );
}

function DeckCard({ conversationId, deck }: { conversationId: string; deck: { deckId: string; title: string; slideCount: number } }) {
  const url = `/api/conversations/${conversationId}/deck/${deck.deckId}`;
  return (
    <div className="deck-card">
      <SquareIcon tone="blue" />
      <div className="deck-meta"><strong>{deck.title}</strong><small>{deck.slideCount} slides · Presentation</small></div>
      <div className="deck-actions">
        <a className="primary-action link-action" href={url} target="_blank" rel="noreferrer">Present</a>
        <a className="secondary-action link-action" href={`${url}?download=1`}>Download .html</a>
      </div>
    </div>
  );
}

function Chat({ detail, data, loading, streamingText, onMessage, onFinish, reload, onValidate, validateResult, onDeck }: {
  detail: ConversationDetail; data: Bootstrap; loading: boolean;
  streamingText: string;
  onMessage: (content: string) => Promise<void>; onFinish: () => Promise<void>; reload: () => Promise<void>;
  onValidate: () => Promise<void>; validateResult: string; onDeck: () => Promise<void>;
}) {
  const [followUp, setFollowUp] = useState("");
  const client = data.clients.find((item) => item.id === detail.conversation.client_id);
  const project = data.projects.find((item) => item.id === detail.conversation.project_id);
  const memories = data.memories.filter((memory) => detail.conversation.scope === "internal"
    ? memory.scope === "company"
    : (memory.scope === "account" && memory.client_id === detail.conversation.client_id)
      || (memory.scope === "project" && memory.project_id === detail.conversation.project_id)
  ).slice(0, 8);
  const lastMessage = detail.messages.at(-1);
  const pendingClarification = lastMessage?.role === "assistant" ? parseClarification(lastMessage.content) : null;
  const hasDeliverable = detail.messages.some((message) => message.role === "assistant" && !parseClarification(message.content) && !parseDeck(message.content));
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
          <span className={`status-pill ${detail.conversation.status !== "completed" ? "working" : ""}`}>{pendingClarification ? "clarifying" : detail.conversation.status.replace("_", " ")}</span>
        </div>
        <div className="conversation-scroll">
          {detail.messages.length === 0 && <div className="empty-conversation"><AssistantMark /><h2>Start the conversation</h2><p>Humanify will use only the sources and knowledge you are authorized to access.</p></div>}
          {detail.messages.map((message) => {
            if (message.role === "user") {
              return <div className="user-message" key={message.id}><div><p>{message.content}</p></div><InitialsAvatar name={data.user.name} /></div>;
            }
            const clarification = parseClarification(message.content);
            if (clarification) {
              const isPending = message.id === lastMessage?.id;
              return isPending
                ? <div className="assistant-block clarification-block" key={message.id}><AssistantMark /><ClarificationCard clarification={clarification} disabled={loading} onSubmit={onMessage} /></div>
                : <div className="clarification-complete" key={message.id}><span>✓</span><div><strong>Task clarified</strong><p>{clarification.questions.length} choices were added to the task context.</p></div></div>;
            }
            const deck = parseDeck(message.content);
            if (deck) {
              return <div className="assistant-block deck-block" key={message.id}><AssistantMark /><DeckCard conversationId={detail.conversation.id} deck={deck} /></div>;
            }
            return <div className="assistant-block" key={message.id}><AssistantMark /><div className="assistant-content"><MarkdownContent content={message.content} /></div></div>;
          })}
          {streamingText && <div className="assistant-block"><AssistantMark /><div className="assistant-content"><MarkdownContent content={streamingText} /></div></div>}
          {loading && !streamingText && <div className="assistant-block thinking"><AssistantMark /><div className="generation-line"><span className="spinner" /> Humanify is thinking...</div></div>}
          {detail.conversation.status === "review_pending" && <div className="success-message"><span>✓</span><div><strong>Your review is ready</strong><p>Confirm what Humanify should remember and reuse.</p></div></div>}
          {detail.conversation.status === "completed" && <div className="quiet-end">This task is complete. Its approved learning is now available for reuse.</div>}
          {detail.conversation.status === "completed" && (
            <div className="deck-run"><button className="secondary-action" type="button" disabled={loading} onClick={onDeck}>Make slides from this</button></div>
          )}
          {detail.conversation.status === "completed" && detail.conversation.skill_id && (
            <div className="validate-run">
              <div><strong>Validate this Skill run</strong><p>Confirm this Skill works on a different input to make it eligible for publishing.</p></div>
              <button className="secondary-action" type="button" disabled={loading} onClick={onValidate}>{loading ? "Validating…" : "Validate this run"}</button>
              {validateResult && <p className={`validate-result ${validateResult.startsWith("✓") ? "pass" : "fail"}`}>{validateResult}</p>}
            </div>
          )}
        </div>
        {detail.conversation.status === "active" && !pendingClarification && (
          <div className="real-chat-composer">
            <textarea value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder="Ask a follow-up..." aria-label="Follow-up message" />
            <button className="secondary-action" type="button" disabled={loading} onClick={reload}>Refresh</button>
            <button className="secondary-action" type="button" disabled={loading || !hasDeliverable} onClick={onDeck}>Make slides</button>
            <button className="secondary-action finish-action" type="button" disabled={loading || !hasDeliverable} onClick={onFinish}>Finish Task</button>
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

function Dashboard({ data, onNewChat }: { data: Bootstrap; onNewChat: () => void }) {
  const [usageOpen, setUsageOpen] = useState<"chats" | "skills" | null>(null);
  const totals = useMemo(() => data.usage.reduce((result, row) => ({ ...result, [row.category]: (result[row.category] || 0) + Number(row.total) }), { chats: 0, skills: 0 } as Record<string, number>), [data.usage]);
  const total = totals.chats + totals.skills;
  const days = useMemo(() => {
    const map = data.usage.reduce((result, row) => {
      result.set(row.day, (result.get(row.day) || 0) + Number(row.total));
      return result;
    }, new Map<string, number>());
    return Array.from({ length: 371 }, (_, index) => {
      const date = new Date(); date.setDate(date.getDate() - (370 - index));
      const key = date.toISOString().slice(0, 10);
      const value = map.get(key) || 0;
      return { key, value, level: value === 0 ? 0 : Math.min(4, Math.ceil(Math.log10(value + 1))) };
    });
  }, [data.usage]);
  return (
    <main className="dashboard-page page-scroll">
      <PageHeading eyebrow="Personal performance" title="My Dashboard" subtitle="See how your work, Skills, and knowledge compound over time." action={<button className="primary-action new-chat-button" type="button" onClick={onNewChat}>+ New Chat</button>} />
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

function memoryBelongsToClient(memory: Memory, clientId: string, projects: Project[]) {
  if (memory.scope === "account") return memory.client_id === clientId;
  if (memory.scope !== "project" || !memory.project_id) return false;
  return projects.some((project) => project.id === memory.project_id && project.client_id === clientId);
}

function KnowledgeManager({ data, view, onViewChange, refresh }: {
  data: Bootstrap; view: KnowledgeView; onViewChange: (view: KnowledgeView) => void; refresh: () => Promise<void>;
}) {
  const [clientId, setClientId] = useState(data.clients[0]?.id || "");
  const [projectId, setProjectId] = useState("");
  const [companyInfo, setCompanyInfo] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const projects = data.projects.filter((project) => project.client_id === clientId);
  const memories = view === "company"
    ? data.memories.filter((memory) => memory.scope === "company")
    : data.memories.filter((memory) => {
      if (!memoryBelongsToClient(memory, clientId, data.projects)) return false;
      return !projectId || memory.scope === "account" || memory.project_id === projectId;
    });
  const addCompanyKnowledge = async () => {
    if (!companyInfo.trim() || busy) return;
    setBusy(true); setNotice("");
    try {
      await api("/api/admin/company-knowledge", { method: "POST", body: JSON.stringify({ text: companyInfo }) });
      setCompanyInfo(""); setNotice("Company Knowledge added."); await refresh();
    } catch (error) { setNotice((error as Error).message); } finally { setBusy(false); }
  };
  return (
    <main className="knowledge-page page-scroll">
      <PageHeading eyebrow="Governed organizational context" title="Knowledge" subtitle="Review confirmed facts together with their scope, confidence, and evidence." />
      <div className="knowledge-tabs" role="tablist" aria-label="Knowledge scope">
        <button role="tab" aria-selected={view === "client"} className={view === "client" ? "active" : ""} type="button" onClick={() => onViewChange("client")}>Client Knowledge</button>
        <button role="tab" aria-selected={view === "company"} className={view === "company" ? "active" : ""} type="button" onClick={() => onViewChange("company")}>Company Knowledge</button>
      </div>
      {view === "client" && (
        <div className="knowledge-filters">
          <label>Client<select value={clientId} onChange={(event) => { setClientId(event.target.value); setProjectId(""); }}><option value="">Select client</option>{data.clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
          <label>Project<select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        </div>
      )}
      {view === "company" && data.user.role === "admin" && (
        <section className="knowledge-add-panel">
          <div><span className="eyebrow">Add company knowledge</span><p>Each non-empty line becomes a confirmed company-level item.</p></div>
          <textarea value={companyInfo} onChange={(event) => setCompanyInfo(event.target.value)} placeholder="One fact per line" />
          <button className="primary-action" type="button" disabled={busy || !companyInfo.trim()} onClick={addCompanyKnowledge}>{busy ? "Adding…" : "Add Knowledge"}</button>
        </section>
      )}
      {notice && <div className="inline-notice" role="status">{notice}</div>}
      <section className="knowledge-library" aria-live="polite">
        <div className="knowledge-library-heading"><div><span className="eyebrow">Confirmed items</span><h2>{view === "company" ? "Company Knowledge" : "Client Knowledge"}</h2></div><span>{memories.length}</span></div>
        {memories.map((memory) => {
          const project = data.projects.find((item) => item.id === memory.project_id);
          const evidence = Object.values(memory.evidence || {}).filter((value) => typeof value === "string" && value.trim());
          return <article className="knowledge-card" key={memory.id}><TriangleIcon /><div><div className="knowledge-card-meta"><span>{memory.scope === "account" ? "Account" : memory.scope === "project" ? project?.name || "Project" : "Company"}</span><span>{Math.round(memory.confidence * 100)}% confidence</span><span>{memory.status}</span></div><h3>{memory.statement}</h3>{(memory.source_date || evidence.length > 0) && <details><summary>View evidence and history</summary>{memory.source_date && <p><strong>Source date:</strong> {memory.source_date}</p>}{evidence.map((value, index) => <p key={`${memory.id}-evidence-${index}`}>{value}</p>)}</details>}</div></article>;
        })}
        {memories.length === 0 && <div className="knowledge-empty">No confirmed Knowledge matches this scope yet. Finish a task and approve its Knowledge suggestions to add the first item.</div>}
      </section>
    </main>
  );
}

function TeamDashboard({ data, refresh, onNewChat }: { data: Bootstrap; refresh: () => Promise<void>; onNewChat: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"employee" | "admin">("employee");
  const [clientName, setClientName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [companyInfo, setCompanyInfo] = useState("");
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
  const addCompanyKnowledge = async () => {
    if (!companyInfo.trim()) return;
    await api("/api/admin/company-knowledge", { method: "POST", body: JSON.stringify({ text: companyInfo }) });
    setCompanyInfo(""); setNotice("Company knowledge added."); await refresh();
  };
  return (
    <main className="team-page page-scroll">
      <PageHeading eyebrow="Organization overview" title="Team Dashboard" subtitle="Support adoption without turning work into surveillance." action={<button className="primary-action new-chat-button" type="button" onClick={onNewChat}>+ New Chat</button>} />
      {notice && <div className="inline-notice">{notice}</div>}
      <div className="team-layout">
        <section className="team-usage-panel">
          <div className="team-metrics"><Metric label="Token Usage" value={formatTokens(totalTokens)} /><Metric label="Skills Created" value={String(totalSkills)} /></div>
          <div className="people-table"><div className="table-head"><span>People</span><span>Token Usage</span><span>Skills Created</span></div>{data.people.map((person) => <div className="person-row" key={person.id}><span className="person-cell"><InitialsAvatar name={person.name} small /><span><strong>{person.name}</strong><small>{person.role}</small></span></span><strong>{formatTokens(Number(person.tokens))}</strong><strong>{person.skills}</strong></div>)}</div>
          <div className="admin-tools">
            <div><span className="eyebrow">Invite teammate</span><div className="admin-form"><input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /><select value={role} onChange={(event) => setRole(event.target.value as typeof role)}><option value="employee">Employee</option><option value="admin">Admin</option></select><button type="button" onClick={invite}>Add invite</button></div></div>
            <div><span className="eyebrow">Create client workspace</span><div className="admin-form"><input value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Client name" /><input value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="First project" /><button type="button" onClick={createClient}>Create</button></div></div>
            <div><span className="eyebrow">Add company knowledge</span><div className="admin-form admin-form-stack"><textarea value={companyInfo} onChange={(event) => setCompanyInfo(event.target.value)} placeholder="One fact per line — becomes Company Knowledge" /><button type="button" onClick={addCompanyKnowledge}>Add</button></div></div>
          </div>
        </section>
        <section className="knowledge-panel side-panel"><div className="panel-header"><h2>Knowledge</h2></div><div className="knowledge-group"><h3>Company Knowledge</h3>{data.memories.filter((memory) => memory.scope === "company").map((memory) => <div className="knowledge-row" key={memory.id}><TriangleIcon /><span>{memory.statement}</span></div>)}</div>{data.clients.map((client) => <div className="knowledge-group" key={client.id}><h3>{client.name}</h3>{data.memories.filter((memory) => memoryBelongsToClient(memory, client.id, data.projects)).slice(0, 3).map((memory) => <div className="knowledge-row" key={memory.id}><TriangleIcon /><span>{memory.statement}</span></div>)}</div>)}</section>
        <section className="sources-panel side-panel"><div className="panel-header"><h2>Clients & projects</h2></div>{data.clients.map((client) => <div className="source-group" key={client.id}><h3>{client.name}</h3>{data.projects.filter((project) => project.client_id === client.id).map((project) => <div className="knowledge-row" key={project.id}><CircleIcon /><span>{project.name}</span></div>)}</div>)}</section>
      </div>
    </main>
  );
}

function ListField({ label, value, onChange }: { label: string; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <label>{label}
      <textarea
        value={(value || []).join("\n")}
        onChange={(event) => onChange(event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))}
        placeholder="One item per line"
      />
    </label>
  );
}

function CreateSkillModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [revision, setRevision] = useState(1);
  const [draft, setDraft] = useState<SkillDraft | null>(null);

  const generate = async () => {
    if (prompt.trim().length < 10) { setErr("Describe the Skill in at least 10 characters."); return; }
    setBusy(true); setErr("");
    try {
      const result = await api<{ skillDraftId: string; definition: SkillDraft; revision: number }>("/api/skill-drafts", {
        method: "POST", body: JSON.stringify({ prompt }),
      });
      setDraftId(result.skillDraftId); setDraft(result.definition); setRevision(result.revision);
    } catch (error) { setErr((error as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    if (!draftId || !draft) return;
    setBusy(true); setErr("");
    try {
      const patched = await api<{ revision: number }>(`/api/skill-drafts/${draftId}`, {
        method: "PATCH", body: JSON.stringify({ revision, definition: draft }),
      });
      setRevision(patched.revision);
      await api(`/api/skill-drafts/${draftId}/save`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      await onSaved();
    } catch (error) { setErr((error as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal create-skill-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" type="button" onClick={onClose}>×</button>
        <SquareIcon tone="violet" />
        <h2>Create a Skill</h2>
        {!draft ? (
          <>
            <p>Describe what this Skill should do and how it should work. Humanify drafts a reusable method you can edit.</p>
            <textarea className="create-skill-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="e.g. Build a competitor teardown: gather public signals, structure strengths and weaknesses, and end with three strategic recommendations." />
            {err && <p className="modal-error">{err}</p>}
            <div className="modal-actions"><button className="primary-action" type="button" disabled={busy || prompt.trim().length < 10} onClick={generate}>{busy ? "Generating…" : "Generate"}</button></div>
          </>
        ) : (
          <div className="draft-editor">
            <label>Name<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
            <label>Purpose<textarea value={draft.purpose} onChange={(event) => setDraft({ ...draft, purpose: event.target.value })} /></label>
            <ListField label="When to use" value={draft.whenToUse} onChange={(value) => setDraft({ ...draft, whenToUse: value })} />
            <ListField label="Steps" value={draft.steps} onChange={(value) => setDraft({ ...draft, steps: value })} />
            <ListField label="Output contract" value={draft.outputContract} onChange={(value) => setDraft({ ...draft, outputContract: value })} />
            <ListField label="Quality checks" value={draft.qualityChecks} onChange={(value) => setDraft({ ...draft, qualityChecks: value })} />
            <p className="privacy-note">Client names, facts, PII, and secrets are removed before this Skill is saved or exported.</p>
            {err && <p className="modal-error">{err}</p>}
            <div className="modal-actions">
              <button className="secondary-action" type="button" disabled={busy} onClick={generate}>Regenerate</button>
              <button className="primary-action" type="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save as my Skill"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function lifecycleLabel(lifecycle?: string) {
  if (lifecycle === "validated") return "Validated";
  if (lifecycle === "archived") return "Archived";
  return "Not validated";
}

function SkillHub({ data, refresh, onUseSkill }: { data: Bootstrap; refresh: () => Promise<void>; onUseSkill: (skill: Skill) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Skill | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const filtered = data.skills.filter((skill) => skill.name.toLowerCase().includes(query.toLowerCase()));
  const isAdmin = data.user.role === "admin";
  const action = async (skill: Skill, value: "publish" | "unpublish") => {
    try { await api(`/api/skills/${skill.id}`, { method: "POST", body: JSON.stringify({ action: value }) }); setSelected(null); await refresh(); }
    catch (error) { window.alert((error as Error).message); }
  };
  return (
    <main className="skill-hub-page page-scroll">
      <PageHeading eyebrow="Build once, reuse everywhere" title="Skill Hub" subtitle="Manage your Skills and discover proven workflows from across the organization." />
      <div className="skill-hub-layout">
        <section className="skill-library">
          <div className="section-title">
            <div><span className="eyebrow">Reusable capability</span><h2>Skills</h2></div>
            <div className="skill-hub-tools">
              <button className="secondary-action" type="button" data-tour="create-skill" onClick={() => setShowCreate(true)}>+ Create Skill</button>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search skills..." />
            </div>
          </div>
          <div className="organization-list">{filtered.map((skill) => <button type="button" key={skill.id} onClick={() => setSelected(skill)}><SquareIcon tone={skill.visibility === "organization" ? "violet" : "neutral"} /><span><strong>{skill.name}</strong><small>{skill.visibility === "organization" ? "Organization Skill" : "Personal Skill"} · {skill.creator}</small></span><span className="creator">{skill.purpose.slice(0, 80)}</span></button>)}{filtered.length === 0 && <div className="empty-row">Complete a useful task, or click Create Skill, to add the first Skill.</div>}</div>
        </section>
        <aside className="activity-feed"><div className="activity-title"><span className="eyebrow">How reuse works</span><h2>One workflow, new context</h2></div><p className="skill-hub-explainer">A Skill stores the general method—not client facts. When you use it, Humanify loads only the knowledge you are authorized to access for the new task.</p></aside>
      </div>
      {selected && <div className="modal-backdrop" onMouseDown={() => setSelected(null)}><div className="modal skill-detail-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}><button className="modal-close" type="button" onClick={() => setSelected(null)}>×</button><SquareIcon tone="violet" /><h2>{selected.name}</h2><p>{selected.purpose}</p><div className="detail-meta"><span><small>Created by</small><strong>{selected.creator}</strong></span><span><small>Visibility</small><strong>{selected.visibility}</strong></span><span><small>Status</small><strong className={`lifecycle-badge ${selected.lifecycle || "active"}`}>{lifecycleLabel(selected.lifecycle)}</strong></span></div><div className="modal-actions"><button className="primary-action" type="button" onClick={() => onUseSkill(selected)}>Use Skill</button><a className="secondary-action link-action" href={`/api/skills/${selected.id}`}>Export SKILL.md</a>{selected.visibility === "organization"
        ? ((selected.owner_id === data.user.id || isAdmin) && <button className="secondary-action" type="button" onClick={() => action(selected, "unpublish")}>Unpublish</button>)
        : (isAdmin && <button className="secondary-action" type="button" disabled={selected.lifecycle !== "validated"} title={selected.lifecycle !== "validated" ? "Validate the Skill on a different task before publishing." : ""} onClick={() => action(selected, "publish")}>Publish</button>)}</div>{!isAdmin && selected.visibility !== "organization" && <p className="modal-hint">Only an admin can publish to the organization, after a passed validation.</p>}</div></div>}
      {showCreate && <CreateSkillModal onClose={() => setShowCreate(false)} onSaved={async () => { setShowCreate(false); await refresh(); }} />}
    </main>
  );
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return <header className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p>{action}</header>;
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

function LandingLogo() {
  return <span className="landing-logo-mark" aria-hidden="true"><i /><i /><i /><i /></span>;
}

function LearnMorePage({ onBack, onLogin, onRegister }: { onBack: () => void; onLogin: () => void; onRegister: () => void }) {
  const sections: Array<{ id: LearnSection; number: string; label: string; summary: string }> = [
    { id: "problem", number: "01", label: "The Problem", summary: "Why useful AI work keeps disappearing" },
    { id: "solution", number: "02", label: "The Solution", summary: "How one task becomes reusable capability" },
    { id: "future", number: "03", label: "Future Plan", summary: "How FDEs help enterprises adopt and evolve" },
  ];
  const solutionSteps = [
    { title: "Bring real work", detail: "Start with the actual task, files, audience, and outcome—not a perfect prompt." },
    { title: "Load context", detail: "Retrieve only the company, account, and project Knowledge the user is authorized to access." },
    { title: "Confirm intent", detail: "A person confirms the objective, audience, and format before the system executes." },
    { title: "Reuse the method", detail: "Reflect on what worked, extract a governed Skill, and validate it on new inputs." },
  ];
  const [active, setActive] = useState<LearnSection>("problem");
  const [solutionFocus, setSolutionFocus] = useState(0);
  const activeIndex = sections.findIndex((section) => section.id === active);

  const move = useCallback((direction: -1 | 1) => {
    const next = (activeIndex + direction + sections.length) % sections.length;
    setActive(sections[next].id);
  }, [activeIndex, sections.length]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (event.key === "ArrowLeft") move(-1);
      if (event.key === "ArrowRight") move(1);
      if (event.key === "Escape") onBack();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [move, onBack]);

  return (
    <main className="learn-page">
      <header className="learn-topbar">
        <button className="learn-brand" type="button" onClick={onBack} aria-label="Back to Humanify home"><LandingLogo /><span>Humanify</span></button>
        <div className="learn-topbar-actions">
          <button className="learn-back" type="button" onClick={onBack}><span aria-hidden="true">←</span> Back to home</button>
          <button className="learn-login" type="button" onClick={onLogin}>Log in</button>
          <button className="learn-start" type="button" onClick={onRegister}>Get started <span aria-hidden="true">↗</span></button>
        </div>
      </header>

      <div className="learn-shell">
        <aside className="learn-sidebar" aria-label="Learn more sections">
          <div className="learn-sidebar-heading"><span>Humanify overview</span><strong>Three ideas.<br />One learning system.</strong></div>
          <nav>
            {sections.map((section) => (
              <button key={section.id} className={active === section.id ? "active" : ""} type="button" onClick={() => setActive(section.id)} aria-current={active === section.id ? "page" : undefined}>
                <span>{section.number}</span><span><strong>{section.label}</strong><small>{section.summary}</small></span><i aria-hidden="true">→</i>
              </button>
            ))}
          </nav>
          <p className="learn-keyboard-hint"><span>←</span><span>→</span> Use arrow keys to explore</p>
        </aside>

        <section className="learn-stage-area" aria-live="polite">
          <div className="learn-stage-frame">
            <div className="learn-stage" key={active}>
              {active === "problem" && (
                <article className="learn-slide learn-slide-problem">
                  <div className="learn-slide-copy">
                    <span className="learn-slide-label">01 · The Problem</span>
                    <h1>AI work disappears when the chat ends.</h1>
                    <p>Teams solve the same problems again and again. Context stays fragmented, strong workflows remain personal, and the next person starts from zero.</p>
                    <div className="learn-slide-takeaway"><span>What gets lost</span><strong>Context · Judgment · Method · Learning</strong></div>
                  </div>
                  <div className="repetition-visual" aria-label="Repeated tasks restarting without shared organizational memory">
                    <div className="repetition-caption"><span>Same task</span><span>New chat</span><span>Start over</span></div>
                    {[0, 1, 2].map((column) => (
                      <div className={`repetition-column repetition-column-${column + 1}`} key={column}>
                        <span>Find context</span><span>Rebuild prompt</span><span>Check assumptions</span><span>Draft output</span>
                      </div>
                    ))}
                    <div className="repetition-reset"><span>×</span> No reusable memory</div>
                  </div>
                </article>
              )}

              {active === "solution" && (
                <article className="learn-slide learn-slide-solution">
                  <header className="learn-solution-heading">
                    <div><span className="learn-slide-label">02 · The Solution</span><h1>Turn one task into reusable organizational capability.</h1></div>
                    <p>Humanify connects authorized context, human judgment, execution, and reflection in one governed learning loop.</p>
                  </header>
                  <div className="learn-solution-flow" aria-label="Humanify workflow">
                    {solutionSteps.map((step, index) => (
                      <button key={step.title} className={solutionFocus === index ? "active" : ""} type="button" onClick={() => setSolutionFocus(index)}>
                        <span>0{index + 1}</span><strong>{step.title}</strong><i aria-hidden="true">{index === 1 ? "◇" : index === 2 ? "✓" : index === 3 ? "∞" : "↗"}</i>
                      </button>
                    ))}
                  </div>
                  <div className="learn-solution-detail">
                    <span>Selected step · 0{solutionFocus + 1}</span><strong>{solutionSteps[solutionFocus].title}</strong><p>{solutionSteps[solutionFocus].detail}</p>
                  </div>
                  <p className="learn-loop-note"><span aria-hidden="true">↻</span> Every reviewed task makes the next task easier to execute, govern, and reuse.</p>
                </article>
              )}

              {active === "future" && (
                <article className="learn-slide learn-slide-future">
                  <div className="learn-future-grid">
                    <div className="learn-future-copy">
                      <span className="learn-slide-label">03 · Future Plan</span>
                      <h1>Deploy with the enterprise. Evolve with the work.</h1>
                      <p>Traditional enterprises do not need another tool dropped at the door. They need a partner who can translate real operating work into trusted, reusable AI capability.</p>
                    </div>
                    <div className="learn-fde-card">
                      <div className="learn-fde-title"><span>FDE</span><div><small>New operating role</small><strong>Forward Deployed Engineer</strong></div></div>
                      <ol>
                        <li><span>01</span><div><strong>Embed</strong><p>Work alongside teams where knowledge and judgment already live.</p></div></li>
                        <li><span>02</span><div><strong>Co-design</strong><p>Turn high-value workflows into governed Humanify Skills.</p></div></li>
                        <li><span>03</span><div><strong>Scale</strong><p>Train internal champions and feed validated learning back into the platform.</p></div></li>
                      </ol>
                    </div>
                  </div>
                  <div className="learn-vision-strip"><strong>Let machines carry repetition.<br />Let people carry judgment.</strong><p>More room to create, decide, build relationships, and own responsibility—the work that needs a human.</p></div>
                </article>
              )}
            </div>

            <div className="learn-controls">
              <span><strong>0{activeIndex + 1}</strong> / 03</span>
              <div className="learn-progress" aria-hidden="true"><i style={{ width: `${((activeIndex + 1) / sections.length) * 100}%` }} /></div>
              <div><button type="button" onClick={() => move(-1)} aria-label="Previous section">←</button><button type="button" onClick={() => move(1)} aria-label="Next section">→</button></div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function LandingPage({ onLogin, onRegister, onLearn }: { onLogin: () => void; onRegister: () => void; onLearn: () => void }) {
  const workflow = [
    ["01", "Bring real work", "Start with a task, files, and the outcome you need—not a perfect prompt."],
    ["02", "Ground it in context", "Humanify retrieves only the company, account, and project Knowledge you are authorized to use."],
    ["03", "Keep people in control", "Clarify the audience, objective, and format before AI execution, then review what the system learned."],
    ["04", "Reuse what works", "Turn a proven method into a governed Skill, run it on new inputs, and validate it before organization-wide reuse."],
  ];
  return (
    <main className="landing-page">
      <nav className="landing-nav" aria-label="Public navigation">
        <a className="landing-brand" href="#top" aria-label="Humanify home"><LandingLogo /><span>Humanify</span></a>
        <div className="landing-nav-links">
          <a href="#how-it-works">How it works</a>
          <button className="landing-learn-link" type="button" onClick={onLearn}>Learn more about Humanify</button>
        </div>
        <button className="landing-login" type="button" onClick={onLogin}>Log in</button>
      </nav>

      <section className="landing-hero" id="top">
        <div className="landing-hero-copy">
          <span className="landing-kicker">AI work that compounds</span>
          <h1>Turn one task into reusable organizational capability.</h1>
          <p>Humanify combines authorized company context, human judgment, and AI execution. When a workflow works, it becomes a governed Skill your team can reuse—not another prompt lost in chat history.</p>
          <div className="landing-hero-actions">
            <button className="landing-primary" type="button" onClick={onRegister}>Get started <span aria-hidden="true">→</span></button>
            <button className="landing-secondary" type="button" onClick={onLearn}>Learn more about Humanify</button>
          </div>
          <div className="landing-proof" aria-label="Humanify product principles">
            <span>Authorized context</span><span>Human approval</span><span>Validated reuse</span>
          </div>
        </div>
        <div className="landing-hero-visual">
          <Image src="/og.png" alt="Humanify workflow turning individual AI-assisted work into reusable team capability" width={1731} height={909} priority unoptimized />
        </div>
      </section>

      <section className="landing-problem" aria-labelledby="landing-problem-title">
        <span className="landing-section-label">The missing layer in enterprise AI</span>
        <h2 id="landing-problem-title">Most AI work disappears when the chat ends.</h2>
        <p>Teams repeatedly solve the same problems. Useful context stays fragmented, strong workflows remain personal, and managers can see token consumption without seeing organizational learning. Humanify connects each task to a controlled learning loop.</p>
      </section>

      <section className="landing-workflow" id="how-it-works" aria-labelledby="landing-workflow-title">
        <div className="landing-section-heading">
          <div><span className="landing-section-label">How it works</span><h2 id="landing-workflow-title">From one useful result to a reusable system.</h2></div>
          <p>Humanify does not automate judgment away. It makes the work, evidence, decisions, and reusable method explicit.</p>
        </div>
        <div className="landing-workflow-grid">
          {workflow.map(([number, title, description]) => <article key={number}><span>{number}</span><h3>{title}</h3><p>{description}</p></article>)}
        </div>
      </section>

      <section className="landing-difference" id="why-humanify" aria-labelledby="landing-difference-title">
        <div className="landing-section-heading landing-section-heading-light">
          <div><span className="landing-section-label">Why Humanify</span><h2 id="landing-difference-title">Not another chatbot. An organizational learning system.</h2></div>
        </div>
        <div className="landing-difference-grid">
          <article><span className="landing-feature-icon">◇</span><h3>Context-aware by permission</h3><p>Every task loads only the Knowledge and Sources the user is authorized to access.</p></article>
          <article><span className="landing-feature-icon">✓</span><h3>Human-in-the-loop</h3><p>People confirm intent before execution and approve what becomes reusable after the task.</p></article>
          <article><span className="landing-feature-icon">↗</span><h3>Methods, not client data</h3><p>Skills preserve the general workflow while client facts, PII, and secrets stay governed.</p></article>
          <article><span className="landing-feature-icon">∞</span><h3>Reuse that must prove itself</h3><p>A Skill runs on new inputs and is validated before it can become organization-wide capability.</p></article>
        </div>
      </section>

      <section className="landing-final-cta" aria-labelledby="landing-cta-title">
        <LandingLogo />
        <h2 id="landing-cta-title">Build knowledge that compounds with every task.</h2>
        <p>Complete real work today. Make the successful method easier to find, govern, and reuse tomorrow.</p>
        <button className="landing-primary" type="button" onClick={onRegister}>Get started <span aria-hidden="true">→</span></button>
      </section>

      <footer className="landing-footer"><a className="landing-brand" href="#top"><LandingLogo /><span>Humanify</span></a><p>Turn work into reusable capability.</p></footer>
    </main>
  );
}

function AuthPage({ initialMode, onAuthed, onBack }: { initialMode: "login" | "register"; onAuthed: () => Promise<void>; onBack: () => void }) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const url = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body = mode === "register" ? { email, password, firstName, lastName, preferredName } : { email, password };
      await api(url, { method: "POST", body: JSON.stringify(body) });
      await onAuthed();
    } catch (error) { setErr((error as Error).message); } finally { setBusy(false); }
  };
  const disabled = busy || !email || !password || (mode === "register" && (!firstName || !lastName));
  return (
    <main className="signin-page">
      <div className="signin-card auth-card">
        <button className="auth-back" type="button" onClick={onBack} aria-label="Back to Humanify overview">← Back</button>
        <span className="assistant-mark">H</span>
        <h1>Welcome to Humanify</h1>
        <p>{mode === "register" ? "Create your account with email and password." : "Log in with your email and password."}</p>
        <div className="auth-tabs">
          <button className={mode === "login" ? "active" : ""} type="button" onClick={() => { setMode("login"); setErr(""); }}>Log in</button>
          <button className={mode === "register" ? "active" : ""} type="button" onClick={() => { setMode("register"); setErr(""); }}>Sign up</button>
        </div>
        <div className="auth-form">
          {mode === "register" && <>
            <div className="auth-name-row">
              <input value={firstName} onChange={(event) => setFirstName(event.target.value)} placeholder="First name" aria-label="First name" />
              <input value={lastName} onChange={(event) => setLastName(event.target.value)} placeholder="Last name" aria-label="Last name" />
            </div>
            <input value={preferredName} onChange={(event) => setPreferredName(event.target.value)} placeholder="Preferred name (optional)" aria-label="Preferred name" />
          </>}
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" aria-label="Email" />
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password (8+ characters)" aria-label="Password" onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />
          {err && <p className="modal-error">{err}</p>}
          <button className="primary-action" type="button" disabled={disabled} onClick={submit}>{busy ? "…" : mode === "register" ? "Create account" : "Log in"}</button>
        </div>
      </div>
    </main>
  );
}

function OnboardingPage({ user, onDone }: { user: User; onDone: () => Promise<void> }) {
  const [mode, setMode] = useState<"company" | "personal">("company");
  const [orgName, setOrgName] = useState("");
  const [orgInfo, setOrgInfo] = useState("");
  const [tasks, setTasks] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      await api("/api/auth/onboarding", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify(mode === "company" ? { mode, orgName, orgInfo } : { mode, tasks }),
      });
      await onDone();
    } catch (error) { setErr((error as Error).message); } finally { setBusy(false); }
  };
  const ready = mode === "personal" || orgName.trim().length > 0;
  return (
    <main className="onboarding-page page-scroll">
      <div className="onboarding-shell">
        <PageHeading eyebrow={`Welcome, ${user.name}`} title="Set up your workspace" subtitle="Tell Humanify a bit about your context. You'll be the admin of this workspace." />
        <div className="scope-picker" role="group" aria-label="Workspace type">
          <button className={mode === "company" ? "active" : ""} type="button" onClick={() => setMode("company")}><strong>Set up a company</strong><small>Company name + info</small></button>
          <button className={mode === "personal" ? "active" : ""} type="button" onClick={() => setMode("personal")}><strong>For personal use</strong><small>Your common tasks</small></button>
        </div>
        {mode === "company" ? (
          <div className="onboarding-form">
            <label>Company name<input value={orgName} onChange={(event) => setOrgName(event.target.value)} placeholder="Acme Inc." /></label>
            <label>Company info — one item per line, becomes Company Knowledge<textarea value={orgInfo} onChange={(event) => setOrgInfo(event.target.value)} placeholder={"We sell B2B analytics software\nExecutive tone: concise and evidence-led\nKey market: mid-market SaaS"} /></label>
          </div>
        ) : (
          <div className="onboarding-form">
            <label>Your common tasks — one per line, becomes Knowledge<textarea value={tasks} onChange={(event) => setTasks(event.target.value)} placeholder={"Draft weekly status updates\nSummarize research papers\nPrepare meeting agendas"} /></label>
          </div>
        )}
        {err && <p className="modal-error">{err}</p>}
        <div className="review-actions"><button className="primary-action" type="button" disabled={busy || !ready} onClick={submit}>{busy ? "Setting up…" : "Enter Humanify"}</button></div>
      </div>
    </main>
  );
}

export function HumanifyApp() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [page, setPage] = useState<Page>("home");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [startingSkill, setStartingSkill] = useState<Skill | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [authView, setAuthView] = useState<AuthView>("checking");
  const [streamingText, setStreamingText] = useState("");
  const [validateResult, setValidateResult] = useState("");
  const [knowledgeView, setKnowledgeView] = useState<KnowledgeView>("client");
  const [showCreateSkill, setShowCreateSkill] = useState(false);
  const [tourReplay, setTourReplay] = useState(0);
  const [draftPrompt, setDraftPrompt] = useState("");

  const refresh = useCallback(async () => {
    try {
      const next = await api<Bootstrap>("/api/bootstrap");
      setData(next); setAuthView("checking"); setError("");
    } catch (nextError) {
      setData(null);
      if (nextError instanceof ApiError && nextError.status === 401) {
        setAuthView("landing"); setError("");
      } else {
        setAuthView("checking"); setError((nextError as Error).message);
      }
    }
  }, []);

  const loadConversation = useCallback(async (id: string) => {
    const next = await api<ConversationDetail>(`/api/conversations/${id}`);
    setConversationId(id); setDetail(next); setValidateResult("");
    setPage(next.conversation.status === "review_pending" ? "review" : "chat");
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const startTask = async (value: { scope: Scope; clientId?: string; projectId?: string; prompt: string; files: File[]; skillId?: string }) => {
    setBusy(true); setError("");
    // Jump into the chat view immediately with an optimistic conversation so the
    // user sees their prompt and a thinking indicator instead of waiting on Home.
    setConversationId(null); setValidateResult("");
    setDetail({
      conversation: { id: "", title: firstSentence(value.prompt), scope: value.scope, status: "active", client_id: value.clientId || null, project_id: value.projectId || null, skill_id: value.skillId || null },
      messages: [{ id: "optimistic-user", role: "user", content: value.prompt, created_at: new Date().toISOString() }],
      sources: [],
      review: null,
    });
    setPage("chat");
    try {
      const created = await api<{ id: string }>("/api/conversations", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ ...value, title: firstSentence(value.prompt) }),
      });
      if (value.files.length) {
        const form = new FormData(); value.files.forEach((file) => form.append("files", file));
        await api(`/api/conversations/${created.id}/sources`, { method: "POST", body: form });
      }
      await sendMessageRequest(created.id, value.prompt, setStreamingText);
      setStartingSkill(null); setDraftPrompt(""); await refresh(); await loadConversation(created.id);
    } catch (nextError) {
      // Return to Home with the prompt preserved so the user can retry.
      setError((nextError as Error).message);
      setDraftPrompt(value.prompt);
      setDetail(null); setConversationId(null); setPage("home");
    } finally { setBusy(false); }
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

  const makeDeck = async () => {
    if (!conversationId) return; setBusy(true);
    try { await api(`/api/conversations/${conversationId}/deck`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } }); await loadConversation(conversationId); }
    catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  const validateSkill = async () => {
    const conv = detail?.conversation;
    if (!conv?.skill_id || !conv?.skill_version_id) { setError("This task is not bound to a Skill version."); return; }
    setBusy(true); setValidateResult("");
    try {
      const result = await api<{ status: string; score: number }>(`/api/skills/${conv.skill_id}/validate`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ skillVersionId: conv.skill_version_id, validationConversationId: conv.id }),
      });
      setValidateResult(result.status === "passed" ? `✓ Validation passed · score ${result.score}` : `✗ Validation failed · score ${result.score}`);
      await refresh();
    } catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  const saveReview = async (draft: ReviewDraft, decisions: { skill: boolean; memories: boolean[] }) => {
    if (!conversationId) return; setBusy(true);
    try {
      await api(`/api/conversations/${conversationId}/review`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          draftId: draft.id,
          skill: { decision: decisions.skill ? "approve" : "reject", value: draft.skill },
          memories: draft.memories.map((memory, index) => ({ decision: decisions.memories[index] ? "approve" : "reject", value: memory })),
        }),
      });
      await refresh(); await loadConversation(conversationId); setPage("chat");
    } catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  const signOut = async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: csrfToken ? { "X-CSRF-Token": csrfToken } : {},
      });
      if (!response.ok) throw new Error("Unable to sign out. Please try again.");
      csrfToken = ""; setData(null); setDetail(null); setConversationId(null); setStartingSkill(null); setPage("home"); setAuthView("landing");
    } catch (nextError) { setError((nextError as Error).message); } finally { setBusy(false); }
  };

  if (!data && authView === "landing") return <LandingPage onLogin={() => setAuthView("login")} onRegister={() => setAuthView("register")} onLearn={() => setAuthView("learn")} />;
  if (!data && authView === "learn") return <LearnMorePage onBack={() => setAuthView("landing")} onLogin={() => setAuthView("login")} onRegister={() => setAuthView("register")} />;
  if (!data && (authView === "login" || authView === "register")) return <AuthPage key={authView} initialMode={authView} onAuthed={refresh} onBack={() => setAuthView("landing")} />;
  if (!data) return <main className="loading-page"><span className="spinner" /><p>{error || "Opening Humanify..."}</p></main>;
  if (!data.user.organizationId) return <OnboardingPage user={data.user} onDone={refresh} />;
  return (
    <div className="app-shell">
      <Sidebar data={data} page={page} navigate={setPage} newTask={() => { setStartingSkill(null); setPage("home"); }} openConversation={loadConversation} signOut={signOut} />
      <div className="content-shell">
        {error && <div className="global-error"><span>!</span>{error}<button type="button" onClick={() => setError("")}>×</button></div>}
        {page === "home" && <Home data={data} startingSkill={startingSkill} initialPrompt={draftPrompt} onStart={startTask} onCreateSkill={() => setShowCreateSkill(true)} onManageKnowledge={(view) => { setKnowledgeView(view); setPage("knowledge"); }} onReplayTour={() => setTourReplay((value) => value + 1)} />}
        {page === "chat" && detail && <Chat detail={detail} data={data} loading={busy} streamingText={streamingText} onMessage={message} onFinish={finish} reload={() => loadConversation(detail.conversation.id)} onValidate={validateSkill} validateResult={validateResult} onDeck={makeDeck} />}
        {page === "review" && detail?.review && <Review detail={detail} saving={busy} onSave={saveReview} />}
        {page === "my-dashboard" && <Dashboard data={data} onNewChat={() => { setStartingSkill(null); setPage("home"); }} />}
        {page === "team-dashboard" && data.user.role === "admin" && <TeamDashboard data={data} refresh={refresh} onNewChat={() => { setStartingSkill(null); setPage("home"); }} />}
        {page === "skill-hub" && <SkillHub data={data} refresh={refresh} onUseSkill={(skill) => { setStartingSkill(skill); setPage("home"); }} />}
        {page === "knowledge" && <KnowledgeManager data={data} view={knowledgeView} onViewChange={setKnowledgeView} refresh={refresh} />}
      </div>
      {showCreateSkill && <CreateSkillModal onClose={() => setShowCreateSkill(false)} onSaved={async () => { setShowCreateSkill(false); await refresh(); setPage("skill-hub"); }} />}
      <ProductTour key={data.user.id} userId={data.user.id} role={data.user.role} page={page} skillCount={data.skills.length} conversationCount={data.conversations.length} replayNonce={tourReplay} />
    </div>
  );
}

async function sendMessageRequest(conversationId: string, content: string, onDelta?: (value: string) => void) {
  const response = await fetch(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify({ content }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as Record<string, string>;
    throw new Error(payload.error || `Request failed (${response.status}).`);
  }
  if (response.headers.get("content-type")?.includes("application/json")) {
    await response.json();
    onDelta?.("");
    return;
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
