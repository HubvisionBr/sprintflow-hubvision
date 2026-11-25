# Linear, Plane and Shortcut: functional inventory and UX patterns (reference for SprintFlow)

Context: SprintFlow is an internal React+Supabase tracker for a 5-10 person innovation team. It already has projects, sprints (goal and dates), tasks (backlog/in_progress/testing/done, priority, difficulty, type BE/FE/DB/N8N, assignee, one dependency, estimated/actual hours with hours required for done), comments, attachments, activity history, velocity/retro/health, portfolio, team metrics, gamification, WhatsApp reports via n8n, and an AI endpoint that creates and updates tasks. Research date: 2026-11-25.

## Linear: planning mechanics (cycles, triage, projects/initiatives, updates/health, estimates, plans)

### Takeaway
Linear's planning model is opinionated automation. Cycles repeat on a fixed cadence and roll unfinished work over on their own. A capacity dial based on the last 3 cycles predicts overload. Triage is a separate inbox with single-key actions. Project health runs on scheduled update reminders and visible staleness. Several advanced pieces are paid only: triage rules and AI, SLAs, Insights, Asks.

### Cited Findings
**Cycles**
- Cycles are enabled per team. They last 1-8 weeks, repeat on a schedule with a shared start day, and start at 12:00 AM in the team's timezone. Up to 15 future cycles can be pre-created. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- An optional cooldown follows each cycle, and issues cannot be assigned to a cooldown. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Unfinished issues in a closing cycle roll over automatically, with no option to keep them in the closed cycle. Issues moved to backlog, triage, canceled or completed during cooldown do not roll over. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Auto-add rule: Started or Completed issues with no cycle go into the current cycle. During cooldown, completed issues go to the previous cycle and started issues to the next one. "Active" means the Unstarted and Started status categories. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Date rules: past cycle dates can't be edited. Shortening a cycle creates a "Cycles paused" gap, and extending one shortens the next. Starting the next cycle early completes the current one, moves open issues over, and can't be reverted. A trailing number in a cycle name carries forward. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Cycles can be subscribed to as calendars (Google Calendar, feed URL, .ics). — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Capacity dial: a cycle that hasn't started shows whether its added work is likely to be completed. It uses the velocity of the previous 3 completed cycles (issue count or points), or an estimate from team size when there is no history. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Cycle graph lines:
  - Gray line: total scope.
  - Blue dotted line: target, spreading the remaining points over the remaining days and flattening on weekends.
  - Yellow: started work, stacked on completed.
  - Solid blue line and bars: completed work.
  - Being at or above the target means on track. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- "Cycle Success" metric: completed issues count fully and started issues count 25%. Example: 5 completed, 4 started and 1 untouched out of 10 gives 60%. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Cmd/Ctrl+I opens the cycle sidebar with the graph. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)

**Triage**
- How issues reach Triage: created by integrations (Slack, Sentry), created inside the Triage view, or created by people outside the team. Triage issues are excluded from normal views by default. — [Linear Docs: Triage](https://linear.app/docs/triage)
- Single-key actions:
  - Accept (`1`): moves the issue to the team's default status.
  - Decline (`2`): sets a Canceled status.
  - Duplicate (`3` or `MM`): moves attachments and customer requests to the canonical issue.
  - Snooze (`H`): hides the issue until a set time or new activity.
  - `G` then `T` opens Triage.
  - A setting can require priority to be set before an issue leaves Triage. — [Linear Docs: Triage](https://linear.app/docs/triage)
- Triage responsibility is a rotation that notifies or auto-assigns the next person. It skips people who are inactive, lack team access or are out of office, and it does not balance existing workload. It can follow PagerDuty, OpsGenie, Rootly or Incident.io schedules. — [Linear Docs: Triage](https://linear.app/docs/triage)
- Triage rules use filter conditions to set team, status, assignee, label, project or priority. They run top-down, and conflicting rules are flagged. — [Linear Docs: Triage](https://linear.app/docs/triage)
- Triage Intelligence is an agentic AI that suggests assignee and labels and surfaces likely duplicates and related issues from workspace history. — [Linear Docs: Triage](https://linear.app/docs/triage)
- Triage rules, responsibility and Triage Intelligence are Business/Enterprise only. — [Linear Docs: Triage](https://linear.app/docs/triage); [Linear Pricing](https://linear.app/pricing)

**Projects, initiatives, updates and health**
- Each project or initiative update carries a health value (On track / At risk / Off track) and a rich-text body. The lead or owner posts the first update, and anyone can post later ones. — [Linear Docs: Updates](https://linear.app/docs/initiative-and-project-updates)
- Reminders:
  - Workspace admins set the cadence: daily, weekly, biweekly or custom, with a day and time.
  - Reminders go only to the lead or owner of In Progress projects and initiatives.
  - Follow-up nudges come 1 and then 2 working days later.
  - Each project can use the workspace default, a custom schedule, or Never. — [Linear Docs: Updates](https://linear.app/docs/initiative-and-project-updates)
- Staleness:
  - "Update Missing" appears when the last update was On Track and is overdue by one cycle plus 3 days.
  - A dashed outline means slightly overdue, and grey means long overdue.
  - Views can be filtered by days since the last update. — [Linear Docs: Updates](https://linear.app/docs/initiative-and-project-updates)
- Auto progress reports summarize what changed since the last update (delays, target-date changes, new leads, milestone progress). Progress is shown only if it moved more than 2%. Updates can post to Slack (per workspace or per project) with comments synced both ways, and to the Inbox. — [Linear Docs: Updates](https://linear.app/docs/initiative-and-project-updates)
- June 2026 changelog: "agent-assisted project updates". The Linear Agent can draft project updates. — [Linear Changelog 2026-06-18](https://linear.app/changelog/2026-06-18-agent-assisted-project-updates); [Linear Agent announcement](https://linear.app/changelog/2026-03-24-introducing-linear-agent)
- May 2026 changelog: per-project Slack channels. — [Linear Changelog 2026-05-21](https://linear.app/changelog/2026-05-21-project-slack-channels)

**Estimates**
- Scales:
  - Exponential: 1, 2, 4, 8, 16.
  - Fibonacci: 1, 2, 3, 5, 8.
  - Linear: 1-5.
  - T-shirt: XS-XL, mapped to Fibonacci values for graphs.
  - An optional extended scale adds two more values. — [Linear Docs: Estimates](https://linear.app/docs/estimates) (as quoted in search snippets; direct fetch returned 404)
- Cycle scope, capacity and velocity use either points or issue count, depending on the team's estimate setting. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)

**Pricing and plan gating (as of the fetch)**
| Plan | Price | Teams | Issues |
|---|---|---|---|
| Free | $0 | 2 | 250 |
| Basic | $10/user/mo, billed yearly | 5 | Unlimited |
| Business | $16/user/mo, billed yearly | Unlimited | Unlimited |
| Enterprise | Custom | Unlimited | Unlimited |
  - All plans: cycles, triage, initiatives, customer requests, agent platform, MCP, Linear Agent and progress reports.
  - Business and above: triage rules, responsibility and intelligence, Issue SLAs, Insights, Asks, guests and private teams.
  - Enterprise only: sub-initiatives and Dashboards.
  - Source: [Linear Pricing](https://linear.app/pricing). A third-party review quotes $12/$18 (probably monthly billing): [DEV review](https://dev.to/pickuma/linear-review-project-management-built-for-software-teams-48en).

**Linear Method** (headings only were retrievable)
- Section titles include:
  - Set the product direction.
  - Set useful goals.
  - Prioritize enablers and blockers.
  - Scope projects down.
  - Build momentum.
  - Write issues, not user stories.
  - Build with users.
  - Launch repeatedly.
  - Build in public. — [Linear Method](https://linear.app/method)

### Inferences
- **High value for SprintFlow (small effort, big feel):**
  - Automatic rollover of unfinished tasks when a sprint closes. SprintFlow sprints have dates, so this is a scheduled job or an action on "close sprint".
  - A capacity dial, computed as the mean of the last 3 sprints' done hours or points against the hours or points planned for the next sprint. SprintFlow already stores estimated hours and velocity.
  - The "cycle success" ratio (done = 100%, started = 25%) as a simple health KPI.
- **Possible SprintFlow extension:** an ideal-line burnup per sprint (scope, started and completed series, flat on weekends). SprintFlow already has velocity and health, so this extends the same data.
- **Map "testing" to a started-category status:** Linear's model uses status *categories* (backlog, unstarted, started, completed, canceled) with custom names inside each. Grouping SprintFlow's fixed statuses into categories would let automations ("started counts 25%", auto-add to sprint) stay generic.
- **Lightweight triage inbox:** requests from n8n, WhatsApp or the AI endpoint could land in a "triage" status with Accept / Decline / Duplicate / Snooze actions and number-key shortcuts. Rules, rotation and SLAs are overkill for 5-10 people.
- **Weekly project update with health:** a reminder to the project lead plus a staleness flag fits the existing WhatsApp/n8n reporting well. The update text could feed the weekly PDF or report.

### Gaps
- Exact current Linear keyboard map beyond what is cited (C for create, Cmd+K command menu, X select, etc.) was not fetched from a primary source this session. The general Cmd+K pattern is widely known, but the specific bindings aren't verified here.
- Linear SLA mechanics (rule conditions, business vs calendar days, breach/high-risk states): the docs page returned 404. Only the Business-tier gating is confirmed.
- Linear Asks, Pulse, Roadmaps/Initiatives timeline, Views and filters, sub-issues and relation types (blocks/blocked by/related/duplicate) were not fetched in detail.
- Project milestones mechanics weren't fetched. Only the mentions inside the updates docs are confirmed.

## Linear: Git integration, AI features, keyboard-first UX, sync engine

### Takeaway
Linear's GitHub integration drives status from Git events. Magic words or the branch name link a PR to an issue. Per-team rules then move the issue on draft/open/review/ready/merge, with branch-specific rules such as staging → "In QA". AI evolved from embedding-based Similar Issues (2023) to Triage Intelligence (2025) and Linear Agent (public beta, March 2026). The speed comes from a local-first sync engine with optimistic updates.

### Cited Findings
**Git integration**
- Cmd/Ctrl+Shift+. copies the issue's git branch name. An optional automation moves the issue to started when the name is copied. — [Linear Docs: GitHub](https://linear.app/docs/github)
- Magic words in PR titles and descriptions:
  - Closing (fix, close, resolve, complete, implement…): apply the "on merge" status.
  - Non-closing (ref, part of, contributes to, towards): move through workflow statuses without applying the merge status.
  - "relates to": links only.
  - `ignore ENG-123`: prevents linking.
  - `Fixes ENG-NEW`: creates a new issue assigned to the PR author. — [Linear Docs: GitHub](https://linear.app/docs/github)
- One PR can link several issues. An issue linked to several PRs changes status only when the *last* PR reaches the required state. — [Linear Docs: GitHub](https://linear.app/docs/github)
- Status automation per team:
  - Triggers: draft, opened, review requested, ready for merge, merged.
  - Defaults: In Progress when a PR opens, Done when it merges.
  - "Ready for merge" requires GitHub to report a mergeable state. — [Linear Docs: GitHub](https://linear.app/docs/github)
- Branch-specific rules match the target branch and support regex, for example merge into staging sets "In QA" and merge into main sets "Deployed". Commit magic words: In Progress on push, Done on the default branch (requires a webhook). Canceling an issue closes its linked open PRs. — [Linear Docs: GitHub](https://linear.app/docs/github)
- PR review state (reviewers and approvals) is shown on the issue attachment. AI-written fields for `{TEAM}-NEW` issues are Business/Enterprise only. — [Linear Docs: GitHub](https://linear.app/docs/github)

**AI**
- Similar Issues shipped 2023-08-03. An engineering talk says it used cosine similarity over embeddings in pgvector. — [Linear changelog timeline](https://linear.app/changelog/timeline); [AI Engineer talk](https://www.ai.engineer/talks/UG9IAdmi2Dg-building-platform-agent-coordination)
- Product Intelligence technology preview (2025-08-14) suggested related and duplicate issues at triage. It was later renamed Triage Intelligence and gained auto-apply of suggestions (Sept/Oct 2025). — [Changelog 2025-08-14](https://linear.app/changelog/2025-08-14-product-intelligence-technology-preview); [Changelog 2025-10-02](https://linear.app/changelog/2025-10-02-issue-discussion-summaries)
- Discussion summaries for issues (2025-10-02). — [Changelog 2025-10-02](https://linear.app/changelog/2025-10-02-issue-discussion-summaries)
- "Linear for Agents" (2025-05-20): agents are first-class users that can be assigned and @mentioned. Launch partners included Devin and ChatPRD. The OpenAI Codex agent integration followed in Dec 2025. — [Changelog 2025-05-20](https://linear.app/changelog/2025-05-20-linear-for-agents); [Changelog 2025-12-04](https://linear.app/changelog/2025-12-04-openai-codex-agent)
- Linear Agent (public beta, 2026-03-24):
  - Uses workspace context to find related issues, draft project updates and flag at-risk work.
  - Opens with Cmd/Ctrl+J and also works in mobile, @Linear comments, Slack and Teams.
  - "Skills" save a conversation as a reusable workflow you can run as a slash command.
  - "Automations" run agent workflows when issues enter triage.
  - Agent and Skills are on all plans. Automations and Code Intelligence are Business/Enterprise and may become usage-based at general availability. — [Changelog 2026-03-24](https://linear.app/changelog/2026-03-24-introducing-linear-agent)
- Code Intelligence (May 2026) lets the agent answer questions about the codebase. — [Changelog 2026-05-14](https://linear.app/changelog/2026-05-14-code-intelligence)
- The Linear agent connects Intercom/Zendesk/Gong tickets to issues and merges duplicate requests (Dec 2025). — [Changelog 2025-12-11](https://linear.app/changelog/2025-12-11-linear-agent-for-intercom-zendesk-gong)

**Sync engine (mostly third-party reverse engineering)**
- The client keeps a near-complete copy of workspace data in IndexedDB. The UI updates locally at once, the change is queued as a transaction, and the server streams back delta packets with sync IDs so clients can detect gaps. The queue supports offline work. — [reverse-linear-sync-engine (GitHub)](https://github.com/Aslam97/reverse-linear-sync-engine); [gist summary](https://gist.github.com/tanvirraj/b8807d0e58ed401731d853d782c567b7)
- Sources conflict on whether IndexedDB is written before or after server confirmation. — [reverse-linear-sync-engine](https://github.com/Aslam97/reverse-linear-sync-engine)

### Inferences
- **High value, low cost:** a "copy branch name" button (for example `sf-123-short-title`) and a GitHub webhook to a Supabase Edge Function.
  - The function parses PR title, body and branch for task IDs.
  - It moves the task to in_progress on PR open, testing on review or merge to staging, and done on merge to main.
  - SprintFlow's rule "done requires actual hours" collides with auto-done. Possible fixes are an auto-transition to "testing" only, or prompting for hours.
- **Optimistic UI fits SprintFlow:** React Query or a similar cache with optimistic mutations plus Supabase Realtime subscriptions gets most of Linear's perceived speed without a full sync engine. A full local-first IndexedDB engine is not justified for a 5-10 person team.
- **AI to copy (SprintFlow already has an AI endpoint):** duplicate/similar-task detection at create time using pgvector in Supabase (the same approach as Linear's v1), discussion summaries, and an agent-drafted weekly project update. The weekly update is a natural fit for the existing WhatsApp/PDF report.

### Gaps
- No official Linear write-up on the sync engine was fetched. Tuomas Artman's talk "Scaling the Linear Sync Engine" is the primary source but wasn't retrieved.
- Linear Pulse/Inbox notification mechanics were not fetched.

## Plane: functional entities, Intake, and paid vs free features

### Takeaway
Plane splits planning into:
- **Cycles:** time-boxes.
- **Modules:** feature or scope groupings with their own status, lead and members, where one work item can sit in many modules.
- **Intake:** a triage queue.
- **Pages:** wiki.
- **Views.**

Free (12 users) includes cycles, modules, basic estimates, project pages and in-app Intake. Initiatives, work item types, custom properties, worklogs (time tracking), dashboards and Plane AI need Pro or above.

### Cited Findings
- Pricing:
| Plan | Price | Users |
|---|---|---|
| Free | $0 | Up to 12 |
| Pro | $6/user/mo annual ($8 monthly) | Unlimited |
| Business | $13/user/mo annual ($15 monthly) | Unlimited |
| Enterprise Grid | Custom | Unlimited |
  — [Plane Pricing](https://plane.so/pricing)
- Feature gating: — [Plane Pricing](https://plane.so/pricing)
  - **Cycles and Modules:** all plans.
  - **Pages:** project pages on Free, Wiki on Pro, nested/shared pages and comments on Business, databases on Enterprise.
  - **Intake:** in-app only on Free/Pro. Forms, email and "responsibility" on Business.
  - **Initiatives and work item types:** Pro and above.
  - **Custom properties:** project-level on Pro/Business, workspace-level with roll-ups on Enterprise.
  - **Time tracking:** historical worklogs on Pro, worklogs with approvals on Business.
  - **Estimates:** basic on Free, advanced on Pro.
  - **Analytics:** progress overview on Free, cycle progress charts on Pro, advanced dashboards on Business.
  - **Plane AI:** 500 credits/seat/month on Pro, 1,000 on Business.
  - **Workflows/approvals:** Business (single workflow) and Enterprise (multiple).
- Intake mechanics:
  - A project admin enables it under Settings > Features (off by default).
  - Sources: in-app, email (a project @plane.email address) and forms (a form URL).
  - Guests create items. Admins and Members can Accept (edit, then "Add to project" in a chosen state), Decline (goes to the Cancelled state), Snooze until a date, or Mark as duplicate (labeled Duplicate and Cancelled). Only Admins delete.
  - Tabs: Open (Pending + Snoozed) and Closed (Accepted, Declined, Duplicate). — [Plane Docs: Intake](https://docs.plane.so/core-concepts/intake)
- Default states (each belongs to a state group):
  - Backlog (default) → backlog
  - Todo → unstarted
  - In Progress → started
  - Done → completed
  - Cancelled → cancelled
  - Triage → triage
  - Source: [Plane state.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/state.py)
- Module status values: backlog, planned (default), in-progress, paused, completed, cancelled. Each module has a lead and members. — [Plane module.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/module.py)
- Plane's own comparison says Shortcut's legacy Projects feature is no longer part of Shortcut's main work model (vendor-authored, biased). — [Plane blog: Plane vs Shortcut 2026](https://plane.so/blog/plane-vs-shortcut-which-should-you-choose-in-2026)

### Inferences
- **Modules vs Cycles:** Plane's split maps to SprintFlow's projects plus sprints, but modules add a cross-cutting "feature/epic" grouping with its own lead, status and dates. For SprintFlow this could be a lightweight "epic/milestone" inside a project. Medium value: worth it only if projects get large.
- **Time tracking:** worklogs are a paid Plane feature, while SprintFlow already has estimated vs actual hours. SprintFlow is ahead here, and multiple worklog entries per task (who/when/how long) would only add detail.
- **Work item types and custom properties are paid in Plane.** SprintFlow's fixed "type" (BE/FE/DB/N8N) is an opinionated, cheaper version. Keep it fixed and skip custom-field engines at this scale.

### Gaps
- Plane Epics: the pricing page didn't list them explicitly, so their tier isn't confirmed.
- Plane's Community Edition (self-hosted, AGPL) feature set vs Plane Cloud Free wasn't confirmed this session.
- Plane AI capabilities in detail, cycle burndown/progress chart mechanics, and Plane auto-archive/auto-close automations weren't fetched.

## Plane: open-source architecture and instructive data model choices

### Takeaway
Plane is AGPL-3.0, about 63k stars, Django backend with a React Router frontend, Postgres and Redis. Its schema shows patterns worth copying in Supabase:
- Soft delete with partial unique indexes.
- Float gap ordering.
- A per-project sequence ID under an advisory lock.
- State groups behind custom states.
- `completed_at` set from the state group.
- Typed bidirectional relations.
- A generic activity log.
- Per-user view preferences stored as JSON.

### Cited Findings
- Repo: AGPL-3.0, about 63.1k stars, top-level `apps/`, `packages/`, `deployments/`, `docs/`. Stack: Django, React Router, Node.js, PostgreSQL, Redis. Docker, Kubernetes and all-in-one installs. — [GitHub makeplane/plane](https://github.com/makeplane/plane)
- **Issue (work item) fields:**
  - name; state FK (defaults to the project's default non-triage state).
  - priority: urgent, high, medium, low, none.
  - start_date and target_date.
  - estimate_point FK to EstimatePoint, plus an integer `point` constrained to 0-12.
  - parent: a self FK for sub-issues.
  - sort_order: float, default 65535; a new item gets max + 10000.
  - completed_at: set automatically when the state's group is completed, cleared otherwise.
  - archived_at, is_draft, type FK to IssueType.
  - Description stored as JSON, HTML, stripped text and binary.
  - external_source / external_id. — [Plane issue.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/issue.py)
- **sequence_id:** last + 1 per project, allocated under a Postgres advisory lock. IssueSequence rows survive issue deletion, so IDs are never reused. — [Plane issue.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/issue.py)
- **IssueRelation types:**
  - duplicate, relates_to (both symmetric)
  - blocked_by ↔ blocking
  - start_before ↔ start_after
  - finish_before ↔ finish_after
  - implemented_by ↔ implements — [Plane issue.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/issue.py)
- **Supporting models:**
  - IssueActivity: verb, field, old_value, new_value, actor, epoch.
  - IssueComment: threaded via parent, `access` INTERNAL/EXTERNAL, edited_at, actor nullable for system comments.
  - IssueLink, IssueAttachment (5 MB cloud limit), IssueSubscriber, IssueReaction, IssueVote (±1).
  - IssueVersion and IssueDescriptionVersion: snapshots. — [Plane issue.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/issue.py)
- **Soft deletes:** `deleted_at` with unique constraints conditional on `deleted_at IS NULL`. The default IssueManager hides triage-group states, archived items, archived projects and drafts. — [Plane issue.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/issue.py)
- **State:**
  - Fields: name, color, slug, sequence (float), group, is_triage, default, external_source/id.
  - Unique (name, project) among non-deleted rows.
  - A new state's sequence is max + 15000.
  - Managers exclude the triage group by default. — [Plane state.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/state.py)
- **Cycle:**
  - Fields: name, description, start/end datetime, owned_by, view_props, sort_order, progress_snapshot JSON, archived_at, logo_props, timezone (default UTC), version.
  - CycleIssue is a join table with a unique (cycle, issue) constraint among active rows. The schema alone doesn't stop an issue from linking to several cycles.
  - CycleUserProperties holds per-user filters, display filters and display properties as JSON. — [Plane cycle.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/cycle.py)
- **Module:**
  - ModuleIssue is many-to-many, so one issue can be in many modules.
  - ModuleMember is a through table for members.
  - ModuleLink holds URLs with JSON metadata.
  - ModuleUserProperties stores per-user view state. — [Plane module.py](https://raw.githubusercontent.com/makeplane/plane/preview/apps/api/plane/db/models/module.py)

### Inferences
- **Directly portable to SprintFlow/Supabase:**
  1. A human-readable per-project key (for example `SF-42`), assigned by a Postgres trigger with an advisory lock or a per-project counter row. This is needed for branch names and magic words.
  2. A `completed_at` timestamp set by trigger on the transition to done. It enables cycle time and lead time metrics. SprintFlow may already infer this from activity history.
  3. A float `sort_order` for manual drag ordering.
  4. A typed `task_relations` table (blocked_by/blocking, relates_to, duplicate) replacing the single dependency column. This allows many dependencies and duplicate marking from triage.
  5. A `progress_snapshot` JSON frozen when a sprint closes, so retros and velocity stay stable even after tasks move.
  6. A generic activity table (field/old/new/actor). SprintFlow already has activity history; check that it covers field-level diffs.
  7. Per-user saved view filters as JSON.
- **Interpreting the cycle join table:** Plane's schema technically allows multiple cycles per issue, but the product behaves as one active cycle per item; the uniqueness is presumably enforced in app logic. That is an inference, not verified in the views code. For SprintFlow, a simple `sprint_id` FK plus a snapshot at close is simpler than a join table.

### Gaps
- `apps/` subfolders (web, admin, space, live, api, proxy) and the live-collaboration stack (Hocuspocus/Yjs for pages) and Celery workers weren't confirmed from the fetched page.
- When `progress_snapshot` is populated isn't visible in the model file.
- Estimate/EstimatePoint model and the Page model weren't fetched.

## Shortcut: stories, epics, objectives, iterations, workflows, reports, Korey AI

### Takeaway
Shortcut's model:
- **Stories** with three fixed types (feature/bug/chore) that share one workflow.
- **Workflows:** state types Backlog/Unstarted/Started/Done, many-to-many with teams.
- **Iterations:** sprints whose state is derived from dates, with burndown and cumulative flow charts locked after the iteration ends.
- **Epics and Objectives** above stories.
- **Korey (Sept 2025):** an AI agent that turns ideas into specs and stories.

### Cited Findings
- Three story types: feature, bug and chore. Chores are work that doesn't change the product. — [Shortcut blog: Story Types](https://shortcut.com/blog/how-to-use-story-types)
- Story types do not have different workflows. — [Shortcut Help: Transition from Jira](https://help.shortcut.com/hc/en-us/articles/25894971621652)
- A workspace starts with 5 default workflow states in 4 types (Backlog, Unstarted, Started, Done). Teams and workflows are many-to-many. Workflows are linear but can transition on VCS events. — [Shortcut Help: Transition from Jira](https://help.shortcut.com/hc/en-us/articles/25894971621652)
- Iterations:
  - Enabled under Settings > Features.
  - State (Unstarted/Started/Done) updates automatically from start and end dates.
  - Stories are moved between iterations by drag and drop.
  - Hovering the progress bar shows story and point counts with % Unstarted / In Progress / Completed. — [Shortcut Help: Iterations Overview](https://www.shortcut.com/help/iterations/iterations-overview)
- The iteration detail page renders blocked/blocking relationships as a Mermaid dependency chart (only within the same iteration), colorable by state or relation type. — [Shortcut Help: Iterations Overview](https://www.shortcut.com/help/iterations/iterations-overview)
- Reports: a burndown (remaining vs ideal) and a Cumulative Flow Diagram on each iteration. Both appear once the iteration starts and lock for retrospective review after it ends. Velocity and Cycle Time charts also exist (linked, details not fetched). — [Shortcut Help: Iterations Overview](https://www.shortcut.com/help/iterations/iterations-overview)
- Korey (launched 2025-09-30, beta):
  - Turns vague ideas into scoped, ready-for-dev stories.
  - Breaks work into sub-tasks and epics.
  - Assigns work to human or AI teammates, with a human approving each handoff at launch.
  - Now described as drafting specs from project context, PRs and conversations, and connecting to GitHub. — [Shortcut blog: Introducing Korey](https://www.shortcut.com/blog/introducing-korey-shortcuts-ai-product-manager); [SiliconANGLE](https://siliconangle.com/2025/09/30/shortcut-debuts-korey-bringing-ai-orchestration-product-management/); [Shortcut Help: Korey](https://www.shortcut.com/help/integrations/korey)
- A G2 reviewer wanted approval before Korey creates stories (4.3/5 from 14 reviews at the time). — [G2: Korey](https://www.g2.com/products/korey/reviews)

### Inferences
- **Locking sprint charts at close** confirms the earlier "snapshot at sprint close" suggestion for SprintFlow retros.
- **Dependency graph per sprint:** SprintFlow has a single task dependency. A Mermaid or React Flow graph of blocked/blocking inside a sprint is cheap and useful for a 5-10 person team.
- **Preview-then-confirm for AI writes:** Korey's "create directly vs approve first" complaint applies directly to SprintFlow's AI endpoint. Offer a proposal step that creates nothing until the user confirms.
- **Feature/bug/chore vs SprintFlow's type:** SprintFlow's type field is a technical-layer classification (BE/FE/DB/N8N), not a work-kind one. A separate kind field (feature/bug/chore) could feed metrics such as the bug ratio per sprint.

### Gaps
- Shortcut Docs, Objectives (formerly Milestones) mechanics, and Velocity/Cycle Time chart definitions weren't fetched.
- Shortcut pricing and plan gating weren't fetched.
- Whether Shortcut auto-rolls unfinished stories or auto-creates iterations on a cadence wasn't confirmed. The overview page doesn't say.

## What makes these tools feel fast and pleasant, and their known limitations

### Takeaway
Speed and pleasantness come from:
- Local-first or optimistic data.
- Single-key and chord shortcuts on every core action.
- Opinionated defaults: automatic cycles, rollover, status categories, auto-add.
- Hidden-by-default noise: triage excluded from views, snoozing.
- Proactive nudges: update reminders, staleness, capacity warnings.

Known limitations: weak reporting and analytics, limited customization, a thin mobile app, and advanced features behind higher paid tiers.

### Cited Findings
- Keyboard-first examples:
  - `1`/`2`/`3`/`H` for triage actions; `G T` to go to Triage; `O T` to switch teams. — [Linear Docs: Triage](https://linear.app/docs/triage)
  - Cmd/Ctrl+I for the cycle panel. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
  - Cmd/Ctrl+Shift+. to copy the branch name. — [Linear Docs: GitHub](https://linear.app/docs/github)
  - Cmd/Ctrl+J for Linear Agent. — [Linear Changelog 2026-03-24](https://linear.app/changelog/2026-03-24-introducing-linear-agent)
- Local-first IndexedDB, optimistic transactions and delta sync. — [reverse-linear-sync-engine](https://github.com/Aslam97/reverse-linear-sync-engine)
- Opinionated automation:
  - Rollover can't be turned off.
  - Auto-add of started issues to the current cycle.
  - Started work counts 25% toward cycle success. — [Linear Docs: Cycles](https://linear.app/docs/use-cycles)
- Reviewer complaints about Linear: limited mobile app, poor or underpowered reporting, limited customization, narrow focus on software teams, structural limits for growth-stage orgs. A design team gave up after about six weeks. Overall sentiment is positive for small teams. — [DEV review](https://dev.to/pickuma/linear-review-project-management-built-for-software-teams-48en); [The Digital Project Manager](https://thedigitalprojectmanager.com/tools/linear-review/); [G2 Linear reviews](https://www.g2.com/products/linear/reviews)
- Paid-tier gating of useful features: Linear Insights, SLAs, Asks and triage rules are Business-only. Plane's worklogs, work item types and custom properties are Pro-only. — [Linear Pricing](https://linear.app/pricing); [Plane Pricing](https://plane.so/pricing)

### Inferences
**UX principles worth copying in SprintFlow (ranked by value for a 5-10 person team):**
1. **Optimistic mutations everywhere**, plus Supabase Realtime for other users' changes, so there are no spinners on status, assignee or priority changes.
2. **A Cmd+K command palette** (cmdk library) that searches and acts on tasks, sprints and projects ("move to testing", "assign to…", "create task in current sprint").
3. **Single-key shortcuts in list and detail views.** Linear-style examples: C create, S status, A assign, P priority, E estimate, number keys in triage. These specific letters are a suggestion, not verified Linear bindings.
4. **Automatic sprint mechanics:** a cadence, rollover at close, auto-add of started tasks to the current sprint, and a snapshot at close.
5. **Capacity warning** when planning a sprint, based on the last 3 sprints' actual hours.
6. **Nudges over dashboards:** weekly health updates and staleness flags, delivered through the existing n8n/WhatsApp channel.
7. **AI with preview/confirm** and duplicate detection.

**Avoid (low value at this size):** SLA engines, triage rotation, multi-workflow approvals, custom field and type engines, sub-initiatives and initiative hierarchies. SprintFlow's portfolio overview already covers the "initiative" view for one small team.

**Reporting is SprintFlow's edge:** reporting is a known weakness of Linear, and SprintFlow's team metrics, velocity/retro and gamification already go beyond it. Keep investing there rather than copying Linear's minimal reporting.

### Gaps
- No primary-source measurements (latency, load times) of perceived speed were found. The UX claims rest on the documented mechanics and third-party analyses.
- Linear's full shortcut list and Plane's and Shortcut's keyboard maps weren't fetched this session.
