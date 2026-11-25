# Code-integrated and open-source PM tools: functional inventory for SprintFlow (GitHub, GitLab, Taiga, OpenProject, Redmine, Leantime)

Research date: 2026-11-25. Sources are primary docs and changelogs unless marked. Relevance tags for SprintFlow (React + Supabase, 5-10 person innovation team): **[HIGH]** = cheap and valuable, **[MED]** = valuable but more work or only partly relevant, **[LOW]** = enterprise scale or low value for a small team.

## 1. GitHub Projects / Issues: fields, views, built-in workflows, sub-issues, issue types, Copilot coding agent

### Takeaway
GitHub's code-to-task link is two simple mechanics: closing keywords in a PR body or commit message (merged to the default branch, the issue closes), and project workflows that map events (issue closed, PR merged) to Status = Done. Since April 2025 GitHub also has hierarchy (sub-issues), org-wide issue types and 50k-item projects. "Assign an issue to Copilot" makes the issue tracker a task queue for an AI agent that opens a draft PR linked to the issue. That is the reverse of SprintFlow's current flow, where the AI reports to the tracker after the work is done.

### Cited Findings
**Closing keywords and linking**
- Keywords: `close, closes, closed, fix, fixes, fixed, resolve, resolves, resolved`. They are case-insensitive and may be followed by a colon (`Closes: #10`, `CLOSES #10`) — [GitHub Docs: Linking a PR to an issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
- Syntax: `KEYWORD #N` in the same repo, `KEYWORD owner/repo#N` across repos. Multiple issues need the keyword repeated for each one (`Resolves #10, resolves #123`) — [GitHub Docs](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
- Keywords are interpreted only when the PR targets the default branch. For other target branches they are ignored and "merging the PR has no effect on the issues" — [GitHub Docs](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
- A PR can link up to 10 issues and an issue up to 10 PRs. Keyword links can only be removed by editing the PR description. Manual links (from the sidebar) can be removed manually — [GitHub Docs](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
- Closing keywords in a commit message close the issue when that commit lands on the default branch, but the containing PR is then not listed as a linked PR — [GitHub Docs](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)

**Built-in project workflows (automations)**
- Default workflows: *Item added to project* sets Status = Todo. *Status changed* closes the issue. *Issue closed* sets Status = Done (on by default). *Pull request closed* sets Status = Done (on by default). *Pull request merged* sets Status = Done (on by default). Separate *Auto-archive* (archives items matching criteria) and *Auto-add* (adds items from a repo matching a filter) workflows are configured under Project menu > Workflows — [GitHub Docs: Using the built-in automations](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations)

**Fields**
- Custom field types: text, number, date, single select (each option has a color and a description), and iteration. Built-in issue-derived fields: issue fields (priority, effort, dates), parent issue, sub-issue progress, linked pull request (with reviewers) and issue type — [GitHub Docs: Understanding fields](https://docs.github.com/en/issues/planning-and-tracking-with-projects/understanding-fields)
- Iteration field: the length is set in days or weeks, and the start date defaults to today. Creating the field auto-creates 3 iterations. **Breaks** can be inserted between iterations (default break length = the last iteration's length). Filters use relative tokens `@current`, `@previous`, `@next` with comparison operators, e.g. `iteration:<@current` — [GitHub Docs: About iteration fields](https://docs.github.com/en/issues/planning-and-tracking-with-projects/understanding-fields/about-iteration-fields)

**Sub-issues, issue types, limits (2025)**
- GA on 2025-04-09: sub-issues (break down work, traverse the hierarchy, progress shown in projects), issue types (one shared set across an org's repos, e.g. Bug and Feature, shown in repo lists and project insights), and advanced search with AND/OR and parentheses (e.g. `is:issue type:Bug OR type:Feature`). The project item limit went from 1,200 to 50,000 — [GitHub Changelog 2025-04-09](https://github.blog/changelog/2025-04-09-evolving-github-issues-and-projects/)
- Limits raised in Dec 2024: 100 sub-issues per parent (was 50) and 25 issue types per org (was 10). A REST API for sub-issues and "close as duplicate" were added — [GitHub Changelog 2024-12-12](https://github.blog/changelog/2024-12-12-github-issues-projects-close-issue-as-a-duplicate-rest-api-for-sub-issues-and-more/) (limits as reported in search summary; also covered by [InfoQ 2025-04](https://www.infoq.com/news/2025/04/github-subissues-journey))
- Issue types are defined at the organization level, while labels are defined per repository — [InfoQ](https://www.infoq.com/news/2025/04/github-subissues-journey)

**Copilot coding agent (AI assigned to issues)**
- Assigning an issue to Copilot starts work. Copilot reacts with 👀, opens a **draft PR linked to the issue** within seconds, and requests review from the assigner when it is done — [GitHub Docs: Using Copilot to work on an issue](https://docs.github.com/en/copilot/using-github-copilot/coding-agent/using-copilot-to-work-on-an-issue); [GitHub Blog](https://github.blog/ai-and-ml/github-copilot/assigning-and-completing-issues-with-coding-agent-in-github-copilot/)
- Copilot PRs are always drafts. The person who requested the PR cannot approve it, so required reviews still apply. Comments on the issue after assignment are not seen by the agent. Iteration happens via `@copilot` comments on the PR. Copilot cannot work on PRs it did not create. It consumes GitHub Actions minutes and premium requests, and requires Copilot Pro, Pro+, Business or Enterprise — [GitHub Docs: About Copilot coding agent](https://docs.github.com/copilot/concepts/coding-agent/about-copilot-coding-agent); [Microsoft Learn module](https://learn.microsoft.com/en-us/training/modules/github-copilot-code-agent/3-assign-track-troubleshoot-copilot-code-agent-tasks)
- Assignment works from GitHub.com, Mobile, API or CLI — [Microsoft Learn](https://learn.microsoft.com/en-us/training/modules/github-copilot-code-agent/3-assign-track-troubleshoot-copilot-code-agent-tasks)
- Docs naming is inconsistent: some pages say "coding agent" and newer paths say "cloud agent" (`/use-copilot-agents/cloud-agent/create-a-pr`). One Enterprise Cloud page still says "public preview" — [GitHub Docs: create a PR (cloud agent)](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/create-a-pr)

### Inferences
- **[HIGH] Closing keywords + "PR merged -> Done".** The cheapest high-value feature for SprintFlow. A GitHub webhook (`pull_request` closed+merged, and/or `push` to main) goes to a Supabase Edge Function, which regex-parses `SF-123` / `fixes SF-123` in the PR title, body, branch name or commits, then moves the task to `done` (or `testing` on PR opened) and records an activity entry. Note that SprintFlow's rule "done requires hours" conflicts with auto-Done. Options: (a) auto-move to `testing` on PR open/merge and leave `done` manual, (b) accept hours from the commit/PR text (Redmine-style `@2h`, see section 5), or (c) prefill actual hours from estimated hours and flag them for review.
- **[HIGH] Mirror GitHub's restriction to the default branch.** This avoids closing tasks on feature-branch merges. Also cap the number of links per PR, as GitHub does (10), to limit spam.
- **[MED] Iteration "breaks" and the `@current`/`@next` filter tokens** are cheap UX wins. SprintFlow already has sprints with dates, so relative filters ("current sprint") in URLs and views are a few lines of code.
- **[MED] Sub-issues with a progress rollup.** SprintFlow has a single dependency per task. A `parent_task_id` with % progress computed from children is a cheap Postgres view.
- **[LOW] Org-wide issue types.** SprintFlow's BE/FE/DB/N8N type already covers this.
- **[MED/strategic] The Copilot pattern** (assign to AI, get a draft PR linked to the task, keep human review mandatory) suggests an "assignee = AI agent" option in SprintFlow. The existing AI endpoint could *pull* tasks assigned to the agent at session start, not only push updates at the end. Copy the guardrail that the requester cannot approve the AI's work.

### Gaps
- I did not fetch the GitHub Projects views docs (table/board/roadmap layouts, group-by, slice-by, field sums) or the Insights charts docs (current/historical charts, X/Y axis configuration). I have no sourced details on chart types or historical-chart plan limits.
- Auto-archive criteria syntax and the auto-add plan limits (number of auto-add workflows per plan) were not covered by the fetched page.
- I did not fetch the GitHub webhook payload specifics (`pull_request.closed` with `merged: true`, `push.commits[].message`). The SprintFlow design above relies on commonly known payload shapes that are not verified here.
- The issue dependencies ("blocked by") GA status in 2025 is unconfirmed. The April 2025 changelog does not mention it.

## 2. GitLab: iterations and cadences, epics, scoped labels / status, burndown, VSA, DORA, time tracking quick actions, MR linking, Duo

### Takeaway
GitLab is the most complete "code-integrated PM" reference. Iteration cadences auto-create sprints and roll unfinished work over at midnight. Quick actions (`/spend 1h30m`, `/estimate 3h`, `/status "In Progress"`) turn comments into structured edits. Value Stream Analytics derives lead and cycle time purely from events (issue created, first commit mentioning `#N`, MR created, merged, deployed). Most of the analytics are Premium/Ultimate, but the mechanics are simple enough to reimplement on Postgres.

### Cited Findings
**Iterations and cadences (Premium/Ultimate)**
- A cadence is a container that automates iteration scheduling. Settings: automation start date (iterations start on that weekday), duration of 1-4 weeks, and number of upcoming iterations to pre-create — [GitLab Docs: Iterations](https://docs.gitlab.com/user/group/iterations/)
- **Roll-over:** if enabled, the GitLab Automation Bot moves all open issues to the next iteration when the current one ends, at midnight instance time (UTC by default). The bot is not a billable user — [GitLab Docs: Iterations](https://docs.gitlab.com/user/group/iterations/)
- With automatic scheduling on, an iteration's title and dates cannot be edited. Switching to automatic re-fits existing iterations. Deleting a cadence deletes all its iterations — [GitLab Docs: Iterations](https://docs.gitlab.com/user/group/iterations/)
- Each iteration report has a **burndown** (progress against total scope) and a **burnup** (daily total count and *weight* of issues added and completed), and can be scoped to a subgroup or project — [GitLab Docs: Iterations](https://docs.gitlab.com/user/group/iterations/)

**Status vs scoped labels**
- Configurable work item statuses were introduced in GitLab 18.2 and became GA in 18.4 (Premium/Ultimate). They extend to Service Desk tickets in 19.6 and epics in 19.7. Five categories: Triage, To do, In progress, Done, Canceled. Done and Canceled statuses close the item. Default statuses are To do, In progress, Done, Won't do and Duplicate. MRs do not have status — [GitLab Docs: Status](https://docs.gitlab.com/user/work_items/status/)
- Scoped labels (`workflow::in-review`) allow one value per scope and do not change open/closed state. GitLab now recommends status for workflow and scoped labels for other single-value attributes (priority, platform) and for MR workflow — [GitLab Docs: Status](https://docs.gitlab.com/user/work_items/status/)

**Auto-closing from commits and MRs**
- Keywords Close, Fix, Resolve and Implement in all forms (Closes/Closed/Closing, Fixes/Fixed/Fixing, Resolves/Resolved/Resolving, Implements/Implemented/Implementing). References can be `#123`, `group/project#123` or a full URL. The default regex begins `\b((?:[Cc]los(?:e[sd]?|ing)|\b[Ff]ix(?:e[sd]|ing)?|\b[Rr]esolv(?:e[sd]?|ing)|\b[Ii]mplement(?:s|ed|ing)?)(:?) +` — [GitLab Docs: Managing issues](https://docs.gitlab.com/user/project/issues/managing_issues/)
- Issues close when a commit or MR with the keyword is pushed or merged to the default branch. Example: "Closes #4, #6, Related to #5" closes #4 and #6 and only links #5. Maintainers can disable this under Settings > Repository > Branch defaults ("Auto-close referenced issues on default branch"). References still appear as links — [GitLab Docs: Managing issues](https://docs.gitlab.com/user/project/issues/managing_issues/)
- An MR can also be linked without a keyword via the MR "Work items" widget or GraphQL, and that link still closes the issue on merge — [GitLab Docs: Managing issues](https://docs.gitlab.com/user/project/issues/managing_issues/)

**Quick actions (comment or description commands)**
- `/estimate 1mo 2w 3d 4h 5m`; `/spend 1h 30m [date]` (negative values subtract); `/label ~bug`, `/relabel`, `/unlabel`; `/assign @x` or `/assign me`; `/iteration *iteration:"Name"` or `/iteration --next`; `/milestone %"Sprint 1"`; `/weight 3`; `/close`, `/reopen`; `/epic &123` (alias of `/set_parent` since 17.10); `/due this Friday` (natural-language date); `/status "In Progress"`; `/blocks #123`, `/blocked_by #123`, `/relate #123`, `/unlink`; `/copy_metadata #123`; `/board_move ~"In Progress"` — [GitLab Docs: Quick actions](https://docs.gitlab.com/user/project/quick_actions/)
- Version notes: epics became work items in 18.1, and `/assign` and `/milestone` were extended to epics in 18.2 — [GitLab Docs: Quick actions](https://docs.gitlab.com/user/project/quick_actions/)

**Value Stream Analytics (VSA)**
- A value stream is a list of stages. Each stage has a start event and an end event, and its duration is end minus start, counting only items that reached the end event — [GitLab Docs: VSA](https://docs.gitlab.com/user/group/value_stream_analytics/)
- Default stages: **Issue** (created until first labeled with a board-list label or added to a milestone), **Plan** (until the first commit that mentions `#N` is pushed), **Code** (first push until MR created, with `Closes #N` linking the MR), **Test** (pipeline time), **Review** (MR created until merged), **Staging** (merged until first production deployment) — [GitLab Docs: VSA](https://docs.gitlab.com/user/group/value_stream_analytics/)
- Lifecycle metrics: **Lead time** = median of issue created to closed. **Cycle time** = median of first reference in an MR commit message to closed, and it needs `#N` in commits. Also new issues and deploys — [GitLab Docs: VSA](https://docs.gitlab.com/user/group/value_stream_analytics/)
- Tiers: Free gets one default value stream with no custom stages, no charts and no DORA. Premium adds custom streams and stages (aggregated in the background, roughly 10-minute delay). Ultimate adds DORA — [GitLab Docs: VSA](https://docs.gitlab.com/user/group/value_stream_analytics/)

**DORA (Ultimate)**
- **Deployment frequency** = mean successful production deployments per day. Production means the env tier is production or the env is named production/prod. Non-CI deployments can be reported via the Deployments API. **Lead time for changes** = median of MR merged to running in production, clamped with `GREATEST(0, deployed - merged)`. **Time to restore** = median time an incident stays open. **Change failure rate** = incidents / production deployments, aggregated daily — [GitLab Docs: DORA](https://docs.gitlab.com/user/analytics/dora_metrics/)

### Inferences
- **[HIGH] Sprint roll-over.** SprintFlow can do this with a Supabase scheduled function (pg_cron) at sprint end: move non-done tasks to the next sprint and log them as "carried over". Carry-over count is also a useful retrospective and health signal.
- **[MED] Auto-created upcoming sprints** (cadence: weekday, 1-4 weeks, N ahead). Cheap, but a 5-10 person team creates sprints rarely, so the value is moderate.
- **[HIGH] Quick actions in comments.** SprintFlow already has comments, so parsing `/spend 2h`, `/estimate 4h`, `/status testing`, `/assign @pedro` and `/blocked_by SF-12` on insert (client-side or in a Postgres trigger or Edge Function) is cheap. It also gives the AI endpoint a compact text protocol. The same grammar can be used in commit messages.
- **[HIGH] Lead and cycle time from SprintFlow's activity history.** SprintFlow already logs status changes. Lead time = created to done. Cycle time = first `in_progress` (or first linked commit, once Git exists) to done. Add stage durations (backlog, in_progress, testing, done) as a Postgres view, which is a lightweight VSA.
- **[LOW-MED] DORA.** It needs deployment events. SprintFlow could accept a "deployed" webhook (from GitHub Actions, Vercel or Supabase deploys) and compute deployment frequency only. Change failure rate and time to restore need incident tracking, which is probably too heavy for this team.
- **Status categories** (Triage/To do/In progress/Done/Canceled) are a cleaner model than free statuses. SprintFlow's fixed backlog/in_progress/testing/done could gain a "canceled/won't do" status that is excluded from velocity.

### Gaps
- GitLab epics and roadmaps (date inheritance from children, roadmap view), the burndown calculation details (weight vs count, legacy milestone burndown) and GitLab Duo AI features (issue summaries, MR summaries, Duo Agent Platform / Duo Workflow in 2025-2026) were not fetched. I have no sourced claims on Duo.
- I did not source GitLab time tracking reports (timelogs report page) beyond the quick actions.
- Board WIP limits and board lists by scoped label were not fetched.

## 3. Taiga: scrum, kanban, epics, issues, wiki, and commit-message integration

### Takeaway
Taiga's most instructive ideas for SprintFlow are (a) **story points split by role** (UX/Design/Front/Back, configurable), which maps directly to SprintFlow's BE/FE/DB/N8N task type, and (b) a minimal commit syntax `TG-123 #closed` that both links a commit and changes status through a push webhook, in one direction only.

### Cited Findings
- Commit syntax `TG-REF #status-slug`, e.g. `TG-123 #closed`, changes status for any user story, task, issue or epic. A plain `TG-123` only attaches the commit — [Taiga Docs: Changing status via commit message](https://docs.taiga.io/changing-elements-status-via-commit-message.html); [Taiga Docs: Attach commits](https://docs.taiga.io/attach-commits-to-elements-via-commit-message.html)
- The GitHub integration uses a repo push webhook configured in Admin > Integrations > GitHub. It is one-way (GitHub to Taiga). There are equivalent integrations for GitLab, Bitbucket and Gogs, plus Slack — [Taiga Docs: GitHub integration](https://docs.taiga.io/integrations-github.html); [Taiga Docs index](https://docs.taiga.io/)
- Linking a GitHub PR directly to a story was a community request, which suggests that PR linking is not native — [Taiga Community](https://community.taiga.io/t/can-i-link-a-github-pr-to-a-story-in-taiga/3229)
- Taiga exposes a full REST API (the same one the web app uses), outbound webhooks, importers (GitHub, Jira, Trello) and Docker as the recommended deployment — [Taiga Docs index](https://docs.taiga.io/)
- Story points are broken down by role. The defaults are UX, Design, Front and Back, and roles are configurable. Example: a 4-point story = 3 Front + 1 Design. Points live on user stories, not tasks, treated as high-level pre-planning estimates — [Taiga Community: 5 estimation methods](https://community.taiga.io/t/5-different-methods-to-estimate-in-agile-part-i/818); [Taiga Google Group (older thread)](https://groups.google.com/g/taigaio/c/XqwgA5PHSyI)

### Inferences
- **[HIGH] Commit syntax `SF-123 #testing`/`#done`.** It is the simplest possible grammar and fits SprintFlow's four statuses (status slug = `backlog|in_progress|testing|done`). It needs only the GitHub `push` webhook and a regex. One-way sync is enough for a small team.
- **[MED] Estimate breakdown by discipline.** A task that touches BE and FE could carry `estimated_hours_by_type` (JSON). Velocity and capacity per discipline (how many BE hours the team burns per sprint) would show where the bottleneck is. The single type per task is simpler and may be good enough.
- **[LOW] Separating "user story" (points) from "task" (hours)** is probably overkill at 5-10 people. SprintFlow tracks hours directly.

### Gaps
- The official Taiga docs index did not describe the scrum backlog, taskboard, burndown, kanban swimlanes/WIP limits, epics or wiki. The role-points sources are community and forum posts, some from about 2015. I found no 2025-2026 Taiga changelog (Taiga 6 vs the "Taiga Next/Tenzu" rewrite status is unverified).

## 4. OpenProject: work packages, Gantt, time/cost, boards, backlogs, meetings, and GitHub integration

### Takeaway
OpenProject's GitHub integration is a useful design reference for a "Git tab" on a task. It suggests a branch name containing the ID, references PRs with `OP#87`, and shows each linked PR's state and CI check status in the work package, with PR events written to the activity log. Notably, it does **not** auto-change work package status.

### Cited Findings
- Links come from a full work package URL or an `OP#87` reference in the PR description or comment (not commits). Links are many-to-many — [OpenProject Docs: GitHub integration](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)
- A "Git snippets" menu offers a branch name including the work package ID, a suggested commit message (title + URL), and a "create branch with empty commit" one-liner so the link exists from the start — [OpenProject Docs](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)
- The GitHub tab lists linked PRs with their state (Open/Merged) and GitHub Actions check state (success/queued). The Activity tab records PR events: first referenced, ready for review, merged, closed — [OpenProject Docs](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)
- The webhook accepts only `check_run`, `issue_comment`, `ping` and `pull_request` (other events return 404). A webhook secret is strongly recommended, because without it signatures are not verified — [OpenProject Docs](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)
- No automatic status change from PR events is described. Deploy-status comments are mentioned — [OpenProject Docs](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)

### Inferences
- **[HIGH] "Copy branch name" button** (`sf-123-short-title`) on each SprintFlow task card. This is zero backend work and makes later webhook matching reliable, because the ID sits in the branch name.
- **[HIGH] A `task_git_links` table** (task_id, kind = branch/commit/pr/deploy, url, state, checks_state, author, created_at) rendered as a "Code" tab on the task, with events appended to the existing activity history.
- **[HIGH] Always validate `X-Hub-Signature-256`** in the Supabase Edge Function. OpenProject's warning applies directly.

### Gaps
- I did not fetch OpenProject's Gantt, time and cost tracking and budgets, agile boards, Backlogs module, wiki or Meetings module docs (meeting agendas linked to work packages, outcomes). These remain unsourced in this note.
- The OpenProject GitLab integration page was not fetched.

## 5. Redmine: issue tracking, time logging, roadmap/versions, custom fields, plugins

### Takeaway
Redmine's instructive mechanic is **logging time from a commit message**: `refs #435 @1h30` adds 1h30m spent time to issue #435. This directly solves SprintFlow's "done requires actual hours" rule when status changes come from Git.

### Cited Findings
- Example from the official time tracking guide: "Fixed something, refs #435 @1h30" adds 1h30m to #435. Referencing and fixing keywords are configured under Administration > Settings > Repositories — [Redmine wiki: RedmineTimeTracking](https://www.redmine.org/projects/redmine/wiki/redminetimetracking)
- Accepted formats in the original patch help text include `refs #123 @1.5`, `@1h30m` and `fixes #123 @1h 30m`. The `@` syntax was chosen because it needs no new keywords — [Redmine Feature #4155](https://redmine.org/issues/4155)
- A 2023 forum report says `refs #123 @1h` works on Redmine 5.0.4 with Git, and that adding `*` to the referencing keywords allows bare `#123` references — [Redmine forum](https://www.redmine.org/boards/2/topics/68050?r=68053)
- Time logging from commits must be enabled in the repository settings. Some formats (`@15min`, `@3.25h`) were reported not to work in 2.4.3 — [Redmine Defect #16126](https://redmine.org/issues/16126)
- Feature #1232 (fixing keywords with more power) is listed as "New" — [Redmine #1232](https://redmine.org/issues/1232?tab=history). The search summary says configurable status per fixing keyword is not built in. This **conflicts** with my training knowledge that Redmine settings allow a fixing keyword to map to an "applied status" and "% done". It is unverified because the settings page returned 503.

### Inferences
- **[HIGH] Accept `@2h` in commit messages, PR descriptions and comments** (`SF-123 #done @2h30`). This fills `actual_hours` so that auto-Done can satisfy SprintFlow's rule. When there is no `@`, move to `testing` and let a human fill in the hours.
- **[MED] Roadmap per version** (a Redmine concept) is equivalent to SprintFlow's sprint or portfolio views, so it adds little.

### Gaps
- redmine.org/projects/redmine/wiki/RedmineSettings returned HTTP 503. I could not verify the fixing-keyword-to-status mapping, the per-tracker keyword configuration, custom field types, the roadmap/versions behavior or the plugin ecosystem. The Redmine 6.x release state for 2025-2026 is also unverified.

## 6. Leantime: goal-oriented PM, canvases, ideas, retrospectives, timesheets, My Work, neurodivergent-friendly design

### Takeaway
Leantime is the strongest "instructive ideas" source for a small team. It connects tasks to goals and strategy (Lean and Business Model Canvas, SWOT, risk), keeps idea boards and retrospectives in the same tool, and puts a personal "My Work" dashboard with time blocking and an emoji task-mood rating at the center, framed as ADHD/neurodivergent-friendly. It is AGPL-3.0, PHP and MySQL.

### Cited Findings
- README feature table: Kanban, Gantt, table, list and calendar views; unlimited subtasks and dependencies; milestones; sprints; time tracking and timesheets; project dashboards, reports and status updates; goal and metric tracking; Lean and Business Model Canvas; SWOT canvas; risk analysis; idea boards; retrospectives (under knowledge management); wikis/docs; S3 or local files; screen and webcam recording; comments on everything; roles with per-project permissions; 2FA; LDAP and OIDC; plugins plus a JSON-RPC API; Slack, Mattermost and Discord integrations; 20+ languages — [GitHub: Leantime/leantime README](https://github.com/Leantime/leantime)
- License AGPL-3.0, with an exception for `/app/Plugins` (which may carry other licenses, including enterprise). Stack: PHP 8.2+, MySQL 8 / MariaDB 10.6+, official Docker image — [GitHub: Leantime/leantime](https://github.com/Leantime/leantime)
- Marketing site: goal-first planning ("to-dos grow out of goals"); "Blueprints" boards (why the project exists, who it serves); an Ideas view with a parking lot; retrospectives; time tracking from the dashboard, projects or timesheets (client billing); sprint burndown reports — [leantime.io](https://leantime.io/)
- My Work Dashboard: customizable widgets across projects, **time blocking with iCal import** (fit tasks between meetings), private notes, whiteboards, AI prioritization — [leantime.io](https://leantime.io/)
- Neurodivergent design: positioned to reduce cognitive overload and "built on behavioral science", with an **emoji-based task rating** used to pair unappealing tasks with enjoyable ones — [leantime.io](https://leantime.io/)
- AI: break large tasks into to-dos, generate project descriptions in a chosen tone, collect and schedule status updates, generate status reports — [leantime.io](https://leantime.io/)
- Third-party listings also mention retrospective boards after sprints and idea boards tied to projects. The official docs repo lists "Research Boards, Idea Management, Retrospectives" pages — [openapps.pro](https://openapps.pro/apps/leantime); [GitHub: Leantime/docs](https://github.com/Leantime/docs)

### Inferences
- **[HIGH] "My Work" view** (all my tasks across projects, sorted by sprint and priority, with today's focus). It is cheap, one query by assignee. SprintFlow is portfolio and team-centric, so this personal view fills a gap.
- **[HIGH] Sprint goal to task linkage.** SprintFlow has sprint goals. Letting a task reference the goal it serves, and reporting % of done hours that served a goal vs unplanned work, is cheap and makes retrospectives sharper.
- **[MED] Emoji effort/mood rating per task** (dread / neutral / fun). It is trivial to add, fits SprintFlow's gamification, and could feed "pair a dreaded task with a fun one" suggestions or a retrospective signal. Value depends on team culture.
- **[MED] Idea board / parking lot** as a pre-backlog column or a separate "ideas" entity with promote-to-task. This is relevant for an innovation team, where ideas arrive faster than capacity.
- **[MED] Lightweight canvases** (Lean Canvas / SWOT per project as a fixed grid of text boxes). Cheap as a JSONB column per project. Useful at innovation-project kickoff, rarely used after.
- **[MED] AI status reports.** SprintFlow already sends WhatsApp reports via n8n. Adding an LLM summary of the week's activity history is the Leantime equivalent.
- **[LOW] Time blocking with iCal import.** It needs calendar integration and has low value relative to the effort.

### Gaps
- docs.leantime.io returned only a "Please wait" loader, so I could not verify the canvas list (empathy map, risk, etc.), the retrospective board columns (e.g. start/stop/continue), the idea board stages, the OKR structure or the latest release (3.x) date. The AI features are vendor marketing and may be cloud/paid-only. Availability in the open-source build is unverified.

## 7. What is cheap to implement on React + Supabase for SprintFlow (synthesis)

### Takeaway
A useful Git integration for SprintFlow fits in one Supabase Edge Function, one table and a regex grammar that borrows from GitHub, GitLab, Taiga and Redmine: `SF-123` links, `fixes SF-123` / `SF-123 #done` changes status, `@2h` logs time, and slash commands work in comments. Lead and cycle time can then be derived from the existing activity history, with no Premium-tier machinery.

### Cited Findings
- Precedents for each grammar element: closing keywords on the default branch only ([GitHub](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue), [GitLab](https://docs.gitlab.com/user/project/issues/managing_issues/)); status slug in the commit, `TG-123 #closed` ([Taiga](https://docs.taiga.io/changing-elements-status-via-commit-message.html)); time in the commit, `refs #435 @1h30` ([Redmine](https://www.redmine.org/projects/redmine/wiki/redminetimetracking)); quick actions `/spend`, `/estimate`, `/status` ([GitLab](https://docs.gitlab.com/user/project/quick_actions/)); ID-in-branch-name snippets and a PR/check status tab ([OpenProject](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)); event-based Status = Done workflows ([GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-built-in-automations)); event-pair stage durations and lead/cycle time ([GitLab VSA](https://docs.gitlab.com/user/group/value_stream_analytics/)); midnight roll-over of open items ([GitLab iterations](https://docs.gitlab.com/user/group/iterations/)).
- Webhook hardening: subscribe only to the needed events and verify the secret signature — [OpenProject Docs](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)

### Inferences
Suggested build order (effort is my estimate):
1. **[HIGH, ~hours] Show a task key `SF-<n>` and a "copy branch name" button** (`sf-123-slug`) on each task. This is front-end only.
2. **[HIGH, ~1-2 days] `github-webhook` Edge Function plus a `task_git_links` table.** Handle `push` (parse commit messages) and `pull_request` (opened -> `in_progress`/`testing`; merged to the default branch with a closing keyword -> `done` if hours exist, else `testing` with a flag). Verify HMAC, use the existing activity history, and store the PR URL, state and author.
3. **[HIGH, ~1 day] Shared parser** (one TypeScript module reused by the webhook, comments and the AI endpoint) for `SF-123`, `(close|fix|resolve)s? SF-123`, `#<status>`, `@<h>h<m>` and `/spend /estimate /status /assign /blocked_by`.
4. **[HIGH, ~0.5 day] Postgres views for lead time, cycle time and time-in-status** from the activity history, plus a sprint carry-over count. These feed the existing velocity and health pages.
5. **[MED] pg_cron sprint roll-over** at the sprint end date (move non-done tasks, log a carry-over event).
6. **[MED] "My Work" page, task-to-sprint-goal link, idea parking lot, emoji mood rating** (Leantime ideas).
7. **[MED/strategic] "Assignee = AI agent" queue** that the AI endpoint pulls at session start, mirroring Copilot's assign-issue-to-agent flow with mandatory human review.
8. **[LOW] DORA deployment frequency** via a deploy webhook. Skip CFR and MTTR unless incidents are tracked.
- The main design tension is SprintFlow's "done requires hours" rule. Auto-Done from a merge should either require `@time` in the PR or commit, or stop at `testing`.

### Gaps
- I did not verify GitHub webhook payload field names or the GitHub App vs repo-webhook trade-offs (fine-grained permissions, installation tokens). Validate against docs.github.com/webhooks before implementation.
- Supabase Edge Function limits (timeouts, body size) for webhook handling were not researched here.
