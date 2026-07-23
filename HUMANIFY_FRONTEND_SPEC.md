# Humanify Frontend Specification

## 1. Document Purpose

This document consolidates the confirmed frontend requirements for the first Humanify prototype. It covers:

- Main page
- Chat and task execution page
- My Dashboard
- Team Dashboard
- Skill Hub
- The automated financial-report demo

The first release may use static mock data and simulated progress. It does not require a working AI model, enterprise database, real file generation, or real token metering.

---

## 2. Product-Wide Rules

### 2.1 Interface Language

- All Humanify interface copy must be in English.
- No Chinese may appear in navigation, buttons, labels, placeholders, system messages, tooltips, confirmation dialogs, empty states, or mock data created by the product.
- Users may enter prompts and upload files in any language.
- Humanify replies in the same language used by the user.
- User-provided filenames and content may remain in their original language.

### 2.2 Roles and Dashboard Names

| User role | Mode label | Dashboard title |
| --- | --- | --- |
| Regular employee | `Employee Mode` | `My Dashboard` |
| Administrator or manager | `Admin Mode` | `Team Dashboard` |

- Do not use `Boss`, `Boss Mode`, or `Boss's Dashboard`.
- Do not use `Employee's Mode`; use `Employee Mode`.
- The account's role determines which mode and dashboard the user sees.
- Users cannot switch themselves into `Admin Mode`.

### 2.3 Shared Sidebar

The main page, chat pages, `My Dashboard`, `Team Dashboard`, and `Skill Hub` use the same persistent left sidebar. The active primary destination is visibly highlighted so users can move between core areas without returning home first.

The sidebar order is:

1. Humanify wordmark and new-chat button
2. Dashboard
3. Skill Hub
4. Recent Skills
5. Recent Chats
6. User identity

Suggested structure:

```text
Humanify                                      [+]

[Dashboard icon] Dashboard
[Toolkit icon]   Skill Hub

Skills
[Square icon] Recent Skill 1
[Square icon] Recent Skill 2
[Square icon] ...

Chats
[Circle icon] Recent Chat 1
[Circle icon] Recent Chat 2
[Circle icon] ...

[Avatar] User Name
         Employee Mode / Admin Mode
```

Sidebar behavior:

- Clicking the `+` button starts a new conversation.
- Clicking `Dashboard` opens `My Dashboard` or `Team Dashboard`, based on the user's role.
- Clicking `Skill Hub` opens the Skill Hub.
- The Skills section initially shows the two most recent Skills.
- The Chats section initially shows the two most recent conversations.
- Clicking the muted ellipsis row expands the complete list.
- Clicking it again collapses the list.
- Clicking an individual recent Skill keeps the user on the current page and shows an English development notice. Skill detail pages are not part of this frontend version.
- Clicking a recent Chat opens that Chat's own saved conversation. It must not redirect every Chat to the financial-report demo.
- Clicking the user area may open an account menu, but it must not allow unauthorized role switching.

---

## 3. Main Page

### 3.1 Goal

The main page helps employees quickly begin work, start a conversation, open their dashboard, access the Skill Hub, and revisit recent Skills and conversations.

### 3.2 Main Content

The main area contains a heading, a large prompt composer, a Quick Start section, and a first-version demo trigger.

#### Heading

```text
What should we work on?
```

#### Prompt composer

Placeholder:

```text
Work with Humanify
```

Controls:

- Bottom-left circular `+` button: attach files.
- Bottom-right circular up-arrow button: send the prompt.

#### Quick Start

Label:

```text
Quick Start
```

Cards:

1. `Create a Skill`
2. `Manage Client Knowledge`
3. `Manage Company Knowledge`

For the first frontend release, these three cards may be non-interactive placeholders.

#### Demo trigger

The first release includes a mockup button:

```text
Run Demo
```

Clicking it starts the automated financial-report scenario described in Section 5.

---

## 4. Chat and Task Execution Page

### 4.1 Layout

The page contains three major areas:

```text
Persistent Sidebar | Conversation Area | Context Panel
```

- The sidebar is identical to the main page sidebar.
- The Conversation Area is the primary working area.
- The Context Panel is divided into Sources, Skills, and Knowledge.
- Users can drag the divider between the Conversation Area and Context Panel to resize both columns.
- Sensible minimum widths should prevent either column from becoming unusable.

### 4.2 Humanify Working Process

The chat page visualizes the complete Humanify workflow.

#### Step 1: User Request

- The submitted prompt appears at the top of the conversation.
- A small employee avatar appears on the right side of the prompt.

#### Step 2: Context Retrieval

Humanify may retrieve and use:

- Company Knowledge
- Client Knowledge
- User-provided files and web links
- Relevant existing Skills

#### Step 3: Details Confirmation

- Humanify identifies missing or important decisions.
- It asks guided questions and presents selectable options.
- Examples include topic, audience, target market, objective, visual style, tone, and output format.
- Recommendations may be informed by Company Knowledge and Client Knowledge.
- The user confirms the important decisions before generation begins.
- This confirmation stage represents Human-in-the-Loop control.

#### Step 4: Generation

- Humanify begins work only after the required details are confirmed.
- The page shows generation progress or status.
- When complete, it displays the generated deliverable with a preview or download action.

#### Step 5: Reflection and Skill Creation

- After completing the work, Humanify evaluates whether the process could be reusable.
- It asks whether the user wants to save the process as a Skill.
- The user makes the final decision.
- If confirmed, Humanify simulates creating the new Skill and adds it to the Context Panel.

### 4.3 Context Panel

The right panel contains three vertically arranged sections.

#### Sources

Shows the sources used during the conversation:

- Files uploaded by the user
- Web links supplied by the user
- Company or client files retrieved by Humanify
- Web sources retrieved by Humanify

Files and web links should use different icons.

#### Skills

Shows both Skills used and Skills created during the conversation.

- `Used Skill`: an existing Skill invoked during the task.
- `Created Skill`: a new Skill saved from the completed process.
- These states must use different icons and visible text labels.
- Do not rely on color alone to distinguish them.

#### Knowledge

Shows knowledge used during the conversation:

- `Company Knowledge`
- `Client Knowledge`

---

## 5. Automated Financial Report Demo

### 5.1 Purpose

The first frontend release must simulate the complete Humanify process without requiring a real backend or AI service.

### 5.2 Entry Behavior

Clicking `Run Demo` on the main page should:

1. Populate the prompt composer.
2. Simulate attaching a financial report.
3. Send the prompt automatically.
4. Open the chat and task execution page.
5. Play the staged Humanify workflow.

Demo prompt:

```text
Based on this financial report, create a presentation for today's meeting.
```

Mock attachment:

```text
Financial Report.docx
```

### 5.3 Details Confirmation

Show the heading:

```text
Details Confirmation
```

Humanify may display a recommendation such as:

```text
Based on the client's presentation preferences, I recommend a concise executive summary with a minimal blue visual style.
```

The confirmation card should resolve to:

| Detail | Confirmed value | State |
| --- | --- | --- |
| Topic | Financial Performance Review | Checkmark |
| Audience | Executive Leadership | Checkmark |
| Visual Style | Minimal, Corporate Blue | Checkmark |

Use `Visual Style`, not `Scene`, for the visual presentation treatment.

### 5.4 Generation Result

Generation status:

```text
Generating your presentation...
```

Generated file card:

```text
Financial Report Presentation.pptx
Presentation - 4.8 MB

[Download]
```

### 5.5 Reflection

Prompt:

```text
Would you like to save this process as a reusable Skill?
```

Actions:

```text
[Create Skill] [Not Now]
```

- The earlier stages may play automatically.
- The demo should pause here so the user makes the Human-in-the-Loop decision.
- Clicking `Not Now` ends the demo without creating a Skill.
- Clicking `Create Skill` simulates Skill creation.

### 5.6 Demo Context Panel

Before Skill creation:

```text
Sources
Financial Report.docx
User Upload

Skills
Presentation Builder
Used Skill

Knowledge
Client Financial Context
Client Knowledge

Executive Presentation Preferences
Company Knowledge
```

After clicking `Create Skill`, add:

```text
Financial Report Slide Maker
Created Skill
```

This avoids displaying a created Skill before the user has approved its creation.

### 5.7 Saved Chat Scenarios

The sidebar includes multiple saved conversations. Each item opens distinct content with its own prompt, confirmation details, output, Sources, Skills, and Knowledge.

Required scenarios:

| Sidebar Chat | Conversation | Primary used Skill |
| --- | --- | --- |
| `Prepare today's finance review` | Financial report presentation | `Presentation Builder` |
| `Analyze Q2 customer growth` | Q2 customer growth analysis | `Data Analytics` |
| `Build a client briefing` | Northstar client briefing | `Client Brief Builder` |
| `Summarize market signals` | Market signals summary | `Market Research Assistant` |

The data-analysis mockup uses `Q2_Customer_Data.csv`, confirms the analysis scope, breakdown, and output, and produces `Q2 Customer Growth Analysis.xlsx`.

---

## 6. My Dashboard

`My Dashboard` retains the persistent application sidebar, with `Dashboard` shown as the active navigation item.

### 6.1 Page Title

```text
My Dashboard
```

### 6.2 Token Usage Card

The top of the page contains one wide Token Usage card.

The left side displays:

```text
Token Usage

Total
15.2K

[Circle icon] Chats  10.4K
[Square icon] Skills  4.8K
```

- Use compact `K` formatting for large values.
- The displayed values may be mock data in the first release.
- Clicking `Chats` expands `Usage by Chat`.
- Each row shows a conversation name and its Token Usage.
- Clicking `Skills` expands `Usage by Skill`.
- Each row shows a Skill name and its Token Usage.
- Clicking the active category again collapses its details.

### 6.3 Token Activity Heatmap

The right side of the Token Usage card uses a GitHub Contributions-style heatmap.

Requirements:

- Display approximately the past 12 months.
- Show abbreviated month labels across the top.
- Show `Mon`, `Wed`, and `Fri` on the left.
- Each square represents one day.
- Higher Token Usage produces a stronger color intensity.
- Use five visual intensity levels, including the zero-usage state.
- Hovering a square shows its date and exact usage.

Example tooltip:

```text
1.4K tokens on July 18, 2026
```

Legend:

```text
Less [five intensity squares] More
```

Supporting caption:

```text
Token activity over the past year
```

The heatmap structure should follow the provided GitHub reference, but its colors should follow Humanify's visual identity.

### 6.4 Personal Assets

Below the Token Usage card are three parallel columns:

```text
Skills | Knowledge | Sources
```

#### Skills

- Shows all Skills built by the employee.
- Each row begins with a square icon.
- Clicking a row opens the Skill detail page.

#### Knowledge

- Shows Knowledge created or contributed by the employee.
- Each row begins with a triangle icon.
- Clicking a row opens its detail page.

#### Sources

- Shows files and web links uploaded by the employee.
- Files use a document icon.
- Web links use a link icon.
- Each row displays the specific filename or link name.
- Clicking a file opens its detail or preview.
- Clicking a web link opens the corresponding page.

---

## 7. Team Dashboard

`Team Dashboard` retains the persistent application sidebar, with `Dashboard` shown as the active navigation item.

### 7.1 Page Title and Access

```text
Team Dashboard
```

- This page is available to authorized users in `Admin Mode`.
- Do not display `Boss` anywhere in the interface.

### 7.2 Overall Layout

Below the title, the page is divided into three columns:

| Area | Approximate width |
| --- | --- |
| Team Usage | 50% |
| Knowledge | 25% |
| Sources | 25% |

### 7.3 Team Usage

Summary metrics:

```text
Token Usage                       Skills
Total                             Total
100K                              100
```

Time control:

```text
Time Range: [This Month]
```

Options:

- `Today`
- `This Week`
- `This Month`
- `This Year`

Changing the time range updates the total Token Usage, total Skills, and employee-level values.

Search and filters:

```text
[Search people...] [All Teams] [All Departments]
```

- Search by employee name.
- Filter by Team.
- Filter by Department.
- Search and filters may be combined.

Employee table:

```text
People                  Token Usage      Skills Created
[Avatar] Yi Wu              15.2K              12
[Avatar] Sebastian          20.0K              15
[Avatar] Youran             13.0K              20
[Avatar] Kim                10.0K               8
```

- Values align under the summary metric columns.
- `Skills Created` makes clear what the number represents.
- Clicking an employee row may open the employee's detailed usage view.

### 7.4 Knowledge

Heading and search:

```text
Knowledge
[Search knowledge...]
```

Knowledge is grouped by its scope:

```text
Company Knowledge
[Triangle icon] Brand Guidelines
[Triangle icon] Internal Policies
[Triangle icon] ...

Client 1
[Triangle icon] Financial Context
[Triangle icon] Presentation Preferences
[Triangle icon] ...

Client 2
[Triangle icon] Market Research
[Triangle icon] Campaign History
[Triangle icon] ...
```

- Each group initially shows two preview items.
- The muted ellipsis row expands the complete group.
- Clicking it again collapses the group.
- Provide accessible English labels such as `Show all` and `Show less` for the ellipsis control.
- Production data should replace `Client 1` and `Client 2` with real client names.

### 7.5 Sources

Heading and search:

```text
Sources
[Search sources...]
```

Groups:

```text
Documents
[Document icon] Financial Report.docx
[Document icon] Brand Guidelines.pdf
[Document icon] Market Research.xlsx

Web Links
[Link icon] Client Website
[Link icon] Industry Report
[Link icon] Market Data
```

- Search applies to both Documents and Web Links.
- Files and links use different icons.
- Clicking a document opens its detail or preview.
- Clicking a web link opens the corresponding page.

---

## 8. Skill Hub

`Skill Hub` retains the persistent application sidebar, with `Skill Hub` shown as the active navigation item.

### 8.1 Page Title and Layout

```text
Skill Hub
```

Do not use `Workspace` or `Working Space` for this page.

Below the title, divide the page into two columns:

- Left: personal Skill management and organization-wide Skill discovery
- Right: recent Skill publishing activity

### 8.2 My Skills

The left column begins with:

```text
My Skills
```

It contains three parallel categories:

```text
Local | Uploaded | Downloaded
```

Definitions:

- `Local`: Skills belonging to the employee that have not been published to the organization.
- `Uploaded`: Skills the employee has published to the organization.
- `Downloaded`: Skills the employee downloaded from other members.

Each category:

- Initially displays two Skill previews.
- Uses a square icon for every Skill.
- Ends with a muted ellipsis row.
- Expands to show all Skills when the ellipsis is clicked.
- Collapses when the control is clicked again.

#### Local actions

Each Local Skill has:

- Circular `x` control: delete the local Skill.
- Circular up-arrow control: publish it to the organization.

Use the product phrase:

```text
Publish to Organization
```

Do not use `Upload to Community`.

#### Uploaded actions

Each Uploaded Skill has a circular `x` control to unpublish or remove it.

#### Downloaded actions

Each Downloaded Skill has a circular `x` control to remove it from the user's library.

#### Confirmations

All publish, delete, remove, and unpublish actions require confirmation.

Publish example:

```text
Publish Skill?

This Skill will become available to everyone in your organization.

[Publish] [Cancel]
```

Remove example:

```text
Remove Skill?

Are you sure you want to remove this Skill from your library?

[Remove] [Cancel]
```

Unpublish example:

```text
Unpublish Skill?

This Skill will no longer be available to other members of your organization.

[Unpublish] [Cancel]
```

### 8.3 Organization Skills

Below My Skills, show:

```text
Organization Skills
```

Do not use the less specific title `All Skills`.

Controls:

```text
[All Teams] [All Departments]
[Search skills...]
```

Skill rows:

```text
[Square icon] Financial Slide Maker        [Avatar] Yi Wu
[Square icon] Client Report Analyzer       [Avatar] Sebastian
[Square icon] Market Research Assistant    [Avatar] Youran
```

- A square icon appears to the left of the Skill name.
- The creator's avatar and name appear on the right.
- Clicking a row opens the Skill detail page.
- Team, Department, and keyword filtering may be combined.

### 8.4 Recent Activity

The right column shows:

```text
Recent Activity
```

Each activity card includes:

- Creator avatar
- Creator name
- Upload activity message
- Skill summary card
- Detail action
- Download action

Example:

```text
[Avatar] Yi Wu uploaded a new Skill.

Financial Report Slide Maker
Creates executive-ready financial presentations from company reports.

[View Details]
[Download]
```

Use `View Details`, not `See Details`.

Download behavior:

- Adds the Skill to the user's `Downloaded` category.
- Changes the action state to `Downloaded`.
- Prevents duplicate downloads.
- Updates My Skills immediately in the prototype.

---

## 9. First-Release Mock Data and Interaction Scope

The first frontend version should simulate the user experience with static or local mock data.

Required simulated interactions:

- Sidebar navigation
- Expand and collapse controls
- Opening recent Chats and Skills
- Attaching and sending the demo prompt
- Resizable chat and context columns
- Staged Details Confirmation and generation states
- Demo file download action
- Human-in-the-Loop Skill decision
- Updating the Context Panel after Skill creation
- Token category expansion on My Dashboard
- Token heatmap hover states
- Time, Team, and Department filters on Team Dashboard
- Skill search and filters
- Publish, remove, delete, and unpublish confirmation dialogs
- Downloading an organization Skill into My Skills

The following may remain placeholder-only in the first version:

- `Create a Skill`
- `Manage Client Knowledge`
- `Manage Company Knowledge`
- Real AI generation
- Real enterprise Knowledge retrieval
- Real token accounting
- Real PowerPoint generation
- Production authentication and permissions

---

## 10. Confirmed Terminology

| Do use | Do not use |
| --- | --- |
| `Skill Hub` | `Workspace`, `Working Space` |
| `My Dashboard` | `Employee Dashboard` as the visible title |
| `Team Dashboard` | `Boss's Dashboard`, `Teams Dashboard` |
| `Employee Mode` | `Employee's Mode` |
| `Admin Mode` | `Boss Mode` |
| `Create a Skill` | `Create New Skills` |
| `Organization Skills` | `All Skills` |
| `Publish to Organization` | `Upload to Community` |
| `View Details` | `See Details` |
| `Visual Style` | `Scene` when describing presentation appearance |
| `Sources` | `Source` as the section heading |
