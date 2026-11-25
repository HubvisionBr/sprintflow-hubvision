# Functional inventory: ClickUp, monday.com, Asana, Wrike, Smartsheet (as references for SprintFlow)

Research note scope: depth on ClickUp and Asana, lighter on monday.com, Wrike and Smartsheet. Research date 2026-11-25. Caveats on method: help.clickup.com returned HTTP 403 and several help.asana.com article URLs returned 404 to direct fetch, so most findings come from search-result extracts of official help pages (cited by URL), supplemented by vendor product pages, vendor forums, and third-party guides (flagged as such). Plan tiers in particular are inconsistent across sources and should be treated as indicative only.

SprintFlow baseline (for relevance tagging): projects, sprints with goals/dates, tasks with fixed statuses backlog/in_progress/testing/done, priority, difficulty, type (BE/FE/DB/N8N), assignee, single dependency, estimated & actual hours (done requires hours), comments, attachments, activity history, velocity/retro/health, portfolio overview, team metrics, gamification, n8n-driven WhatsApp reports (daily, weekly PDF, custom scheduled), AI endpoint that creates/updates tasks. Team size about 5-10.

Relevance tags used below: [HIGH] worth copying for a 5-10 person team, [MED] maybe or a light version, [LOW] enterprise-scale, skip.

## 1. Custom fields, custom task types/statuses, templates, recurring tasks

### Takeaway
ClickUp models statuses as hierarchical, inheritable sets inside three fixed status groups (Active / Done / Closed) and treats custom task types as labels on tasks, with recurrence available on all plans; this "fixed semantic groups + renameable statuses" design is the main pattern worth copying, while per-list status customization is overkill for a single small team.

### Cited Findings
- ClickUp has three default status groups: Active, Done and Closed. Custom statuses can be added to Active and Done but not to Closed (Closed statuses can only be renamed). — [ClickUp Help: Manage task statuses](https://help.clickup.com/hc/en-us/articles/6309452618647-Manage-task-statuses)
- ClickUp statuses can be defined at Space, Folder, Subfolder and List level; lower levels inherit from the parent by default (Lists inherit their Folder's statuses). Status templates exist (Kanban, Marketing, Scrum). — [ClickUp Help: Manage task statuses](https://help.clickup.com/hc/en-us/articles/6309452618647-Manage-task-statuses)
- ClickUp Custom Task Types let tasks represent different kinds of work; only Workspace owners/admins can edit and delete them; a default custom task type can be set per List; availability/limits vary by plan. — [ClickUp Help: Customizable ClickUp features](https://help.clickup.com/hc/en-us/articles/9559764679831-Customizable-ClickUp-features)
- Via API, a task's type is set using a custom task type ID (custom_item_id). — [ClickUp Developer docs: Custom Task Types](https://developer.clickup.com/docs/custom-task-types)
- A third-party guide claims a custom task type is "only a label" (statuses and fields are still set at Space/Folder/List level), with a limit of 100 types per workspace and a Free-plan cap of 20 uses; these numbers were not found in official pages. — [IT Visionists](https://itvisionists.com/custom-task-types-in-clickup/)
- ClickUp recurring tasks are available on every plan; options include skipping weekends and setting a specific status on the new occurrence; tasks in a Closed status, archived tasks, and tasks with 500+ subtasks will not recur. — [ClickUp Help: Use recurring tasks](https://help.clickup.com/hc/en-us/articles/6309885016471-Use-recurring-tasks)
- Asana custom fields include formula custom fields that compute values from other numeric fields (example: a "Capacity" field = weeks x allocation), which can then be used as the effort measure in Workload. — [Asana Help: Formula custom fields](https://help.asana.com/s/article/formula-custom-fields?language=en_US)
- ClickUp Sprint Points are a "ClickApp" turned on per Space; you set the allowed point values; optional rollup makes subtask points count toward the parent. — [ClickUp Help: Use Sprint Points](https://help.clickup.com/hc/en-us/articles/6303883602327-Use-Sprint-Points)
- Smartsheet project sheets use designated Start Date, End Date, Duration, % Complete and Predecessors columns; with dependencies on, editing any two of Start/End/Duration auto-calculates the third, and formulas cannot be used in those columns. — [Smartsheet Help: Activate dependencies and use predecessors](https://help.smartsheet.com/articles/765727-enabling-dependencies-using-predecessors)

### Inferences
- [HIGH] SprintFlow already has fixed statuses; the ClickUp "status group" idea (each custom status maps to a semantic group: not-started / active / done / closed) would let the team add e.g. "code review" without breaking velocity/health metrics, because metrics key off the group rather than the status name.
- [MED] Task "type" in SprintFlow (BE/FE/DB/N8N) is closer to a ClickUp label/tag than a ClickUp Custom Task Type (which is about Bug vs Feature vs Milestone). A small "kind" field (feature/bug/chore/spike) could complement the tech-area type.
- [MED] Recurring tasks (e.g., weekly deploy checklist, monthly dependency upgrade) are cheap to implement and on all ClickUp plans, suggesting they are a baseline expectation. The ClickUp rules (do not recur from closed/archived; skip weekends; set status on new copy) are a good spec.
- [LOW] Fully user-defined custom fields with per-level inheritance: high complexity, a major source of ClickUp bloat (see section 11). A small team can live with a few hard-coded fields plus maybe 1-2 free "tags".
- [MED] Formula fields (Asana) are a niche power feature; SprintFlow can compute derived metrics (estimate vs actual variance) in code instead.

### Gaps
- Could not retrieve ClickUp's official task-template / list-template / sprint-template help pages (403); no cited mechanics for "template with relative dates" etc.
- No verified data on Asana's custom field type list, Asana project templates, or monday column types beyond those cited elsewhere in this note.

## 2. Views: list, board, table, calendar, gantt/timeline, workload, mind map, forms

### Takeaway
All tools converge on the same view set over one task dataset; the intake Form view (each submission becomes a task with answers mapped to fields, plus simple conditional show/hide) is the most transferable item for a small team, alongside Workload and a Gantt that understands dependencies.

### Cited Findings
- ClickUp Forms: every submission automatically creates a task in a designated List; answers can be mapped to task fields and Custom Fields. — [Upsys Consulting: ClickUp Forms guide](https://www.upsys-consulting.com/en/blog/clickup-forms-guide); [ClickUp Forms feature page](https://clickup.com/features/forms)
- ClickUp Form conditional logic is configured per question via a toggle and can only reference earlier questions (reordering questions can break logic). — [ClickUp Help: Add questions to a Form](https://help.clickup.com/hc/en-us/articles/30688109079191-Add-questions-to-a-Form)
- Question types that support conditional logic (per one guide): Assignee, Checkbox, Dropdown, Label, People, Priority, Status; another reviewer calls the logic basic (show/hide, not decision trees). Plan gating for conditional logic is disputed (one guide says Business Plus/Enterprise). — [Work Management Hub: ClickUp Forms 2026](https://workmanagementhub.com/clickup-forms-setup-guide-2026/); [Consultevo](https://consultevo.com/clickup-forms-conditional-logic-guide/)
- ClickUp Workload view measures work by sprint points, task count, or time estimates, displayed by day, week, or month, with a capacity setting. — [ClickUp Help: Use Workload view](https://help.clickup.com/hc/en-us/articles/6310449699735-Use-Workload-view)
- ClickUp Docs can be added as a Doc view on a Space, Folder or List, so docs sit next to the related tasks. — [ClickUp Help: Customizable ClickUp features](https://help.clickup.com/hc/en-us/articles/9559764679831-Customizable-ClickUp-features)
- Asana forms: form submission is a rule trigger; branching forms are said to require the Advanced tier (third-party claim). — [Asana Rules feature page](https://asana.com/features/workflow-automation/rules); [Work Management Hub: Asana automation rules 2026](https://workmanagementhub.com/asana-automation-rules-setup-guide/)
- Smartsheet: the critical path is shown only in Gantt view via a "Show Critical Path" icon, highlighting items in red. — [Smartsheet Help: Display the critical, driving, and summary paths](https://help.smartsheet.com/articles/1979152-tracking-a-project-s-critical-path)
- monday.com: Workload View visualizes each team member's capacity; Gantt/Timeline views exist; dependencies are Pro plan and up. — [monday.com Support: Project management with monday.com](https://support.monday.com/hc/en-us/articles/360014437599-Project-management-with-monday-com)

### Inferences
- [HIGH] Intake form view: a public/internal form ("request a feature/bug for the innovation team") that creates a backlog task with mapped fields (project, type, priority) is small to build on Supabase and removes WhatsApp/chat requests getting lost. Conditional logic can be skipped initially.
- [HIGH] Calendar and timeline/gantt of sprint tasks using due dates + the existing single dependency; a list/board/table trio is likely already present.
- [MED] Workload view (see section 6) with hours as the unit, since SprintFlow already has estimated hours.
- [LOW] Mind map view, "everything view", per-location custom views with saved filters per user: low value at 5-10 people.

### Gaps
- No verified source fetched for ClickUp Mind Map view, Asana Timeline/Gantt specifics, or a complete per-tool view list (official help 403/404). Report writer should treat view parity as common knowledge but uncited here.

## 3. Dashboards / reporting widgets, sprint widgets, portfolio dashboards

### Takeaway
ClickUp's Sprint reporting is built on a "forecast" (points or time estimate committed at sprint start, optionally auto-locked) that feeds burndown and velocity cards, with automatic rollover of unfinished work; Asana's portfolio-level reporting centers on a Progress tab that generates status updates with project-status breakdown and charts.

### Cited Findings
- ClickUp: points (or time estimates) committed to a sprint become the sprint forecast that feeds burndown and velocity charts. — [ClickUp Help: How to set up Sprint planning for Agile teams](https://help.clickup.com/hc/en-us/articles/40976121279639-How-to-set-up-Sprint-planning-for-Agile-teams)
- ClickUp forecast locking is manual by default; it can be set to lock automatically using the points or time estimates present at sprint start. Sprint automations and Sprint Dashboard cards require the Business plan or higher. — [ClickUp Help: Lock your Sprint forecast](https://help.clickup.com/hc/en-us/articles/14146516815511-Lock-your-Sprint-forecast)
- ClickUp burndown card plots remaining work vs time; velocity card compares committed vs completed points across 3 to 10 sprints (default x-axis: last 7 sprints); the measure of effort (points or time estimates) comes from Sprint settings. — [ClickUp Help: Sprint Velocity cards](https://help.clickup.com/hc/en-us/articles/13326819256983-Sprint-Velocity-cards); [ClickUp Help: Sprint planning setup](https://help.clickup.com/hc/en-us/articles/40976121279639-How-to-set-up-Sprint-planning-for-Agile-teams)
- ClickUp sprint automations move unfinished work into the next sprint. — [ClickUp Sprints feature page](https://clickup.com/features/sprints)
- Rollover fires only when the sprint is completed via the Sprint Actions menu and is enabled in Sprint Folder settings; settings changes do not apply retroactively to existing sprints (third-party troubleshooting guide). — [Work Management Hub: ClickUp Sprints not working](https://workmanagementhub.com/clickup-sprints-not-working-fix-2026/)
- Automations can set a field but not add to it, so carried-over points must be re-entered manually (consultancy observation). — [Upsys Consulting: ClickUp Agile](https://www.upsys-consulting.com/en/blog/agile-scrum-project-management-clickup)
- ClickUp blog describes sprint schedule configuration by length, anchor day and cadence. — [ClickUp blog: How to set a sprint schedule](https://clickup.com/blog/how-to-set-a-sprint-schedule/)
- Asana portfolios: the Progress tab can generate a status update including a summary, project status breakdown, and charts. — [Asana Forum: Portfolio rules announcement](https://forum.asana.com/t/save-time-and-manage-portfolio-workflows-at-scale-with-portfolio-rules/915400); see also [n-frames: Asana dashboards, portfolios & goals](https://www.n-frames.com/asana-reporting/)
- ClickUp dashboards with large workspaces are reported by users to take 30+ seconds to render. — [Is ClickUp Worth It? (get-alfred.ai)](https://get-alfred.ai/blog/is-clickup-worth-it)
- monday.com: a dashboard widget aggregates tracked hours across boards/projects (third-party). — [Stiltsoft: time tracking report in monday.com](https://stiltsoft.com/blog/how-to-set-up-and-automate-time-tracking-report-in-monday-com/)

### Inferences
- [HIGH] Forecast locking: SprintFlow's velocity becomes much more honest if it snapshots committed hours/difficulty at sprint start ("forecast") and compares with completed at close. Scope added mid-sprint then shows as scope creep instead of inflating velocity. This is a cheap, high-value adoption.
- [HIGH] Sprint close with rollover: an explicit "close sprint" action that moves unfinished tasks to the next sprint (with a record of how many rolled over) feeds the retrospective/health metric. Avoid ClickUp's pitfall of losing carried-over effort: keep original estimate and record "carried over" flag.
- [HIGH] Burndown/burnup in hours (SprintFlow uses hours as effort) is a direct analogue of ClickUp's burndown card.
- [MED] Velocity window configurable 3-10 sprints is a nice detail; default ~6-7.
- [MED] Auto-generated portfolio status summary (Asana) maps well to SprintFlow's existing weekly PDF; the AI endpoint could draft the summary text.
- [LOW] Fully configurable drag-and-drop dashboard builders with dozens of widget types: performance cost and complexity; fixed opinionated dashboards suit a small team.

### Gaps
- No complete list of ClickUp dashboard card types or Asana dashboard chart types was retrieved.
- monday dev sprint burndown mechanics not found in this session.
- Cumulative flow diagram availability in ClickUp not verified.

## 4. Automations: trigger/condition/action, recurring automations, integrations, webhooks

### Takeaway
ClickUp and Asana share a "one trigger -> optional conditions -> ordered actions" model scoped to a container (list/folder/project), with monthly action quotas in ClickUp and branching (if/else) in Asana; Asana AI Studio adds AI steps (classify, route, check) inside the same rule graph.

### Cited Findings
- ClickUp automations = Triggers + optional Conditions + Actions. Triggers apply to tasks, subtasks, or both in a Space, Folder or List; actions run top-to-bottom in the order added and can be reordered by drag and drop. — [ClickUp Help: Create an Automation](https://help.clickup.com/hc/en-us/articles/30241682127127-Create-an-Automation); [ClickUp Help: Automations overview](https://help.clickup.com/hc/en-us/articles/6312102752791-Automations-overview)
- ClickUp scope: an automation on a List affects only that List's tasks; on a Folder, all Lists in it. Multiple automations with the same trigger fire at the same time. — [ClickUp Help: Automations overview](https://help.clickup.com/hc/en-us/articles/6312102752791-Automations-overview)
- ClickUp monthly automation action usage is capped by plan; when exceeded, the Workspace's automations pause for the rest of the month. — [ClickUp Help: Automations overview](https://help.clickup.com/hc/en-us/articles/6312102752791-Automations-overview)
- A third-party source states a ClickUp automation supports up to 1 trigger, 15 conditions, 6 actions (not confirmed in official help). — [cloudwards: ClickUp automations 2026](https://www.cloudwards.net/clickup-automations)
- ClickUp Automation Conditions can filter on fields including task type, and conditions are also used when building Agents. — [ClickUp Help: Use Automation Conditions](https://help.clickup.com/hc/en-us/articles/6312136485527-Use-Automation-Conditions)
- ClickUp offers suggested automations, prebuilt templates, or custom builds; ClickUp's blog lists 20 example recipes. — [ClickUp Help: Create an Automation](https://help.clickup.com/hc/en-us/articles/30241682127127-Create-an-Automation); [ClickUp blog: 20 automation examples](https://clickup.com/blog/automation-examples/)
- Asana rules: a single rule can perform multiple actions from one trigger; common triggers include task updates, date changes, form submissions; actions include reassigning, moving tasks, changing fields, sending messages, asking for approvals, adding tasks to other projects. Created via Customize > Add Rule. — [Asana Rules feature page](https://asana.com/features/workflow-automation/rules)
- Asana added conditions and branching ("if" checks) to rules so one rule runs different actions depending on conditions. — [Asana Forum: Introducing conditions and branching in rules](https://forum.asana.com/t/introducing-conditions-and-branching-in-rules/520062)
- Asana release notes: for Starter-tier users "Rules are now automations"; AI Teammates can create and edit rules through the rule builder, which the user reviews and publishes. — [Asana Help: Release notes](https://help.asana.com/s/article/release-notes?language=en_US)
- Asana portfolio rules: triggers include work added/removed from the portfolio and status changes; actions include status reminders, adding/removing members, updating statuses, fields, dates. Availability disputed (Enterprise/Enterprise+ only vs Advanced & Enterprise new plans). — [Asana Forum: Portfolio rules](https://forum.asana.com/t/save-time-and-manage-portfolio-workflows-at-scale-with-portfolio-rules/915400)
- Asana AI Studio: workflows trigger on a new task, form submission or any project event; AI steps check, classify or route items; example flow branches by deal tier with human-input and executive-approval steps; AI Studio can assemble triggers/conditions/actions from a plain-language description. — [Asana AI Studio page](https://asana.com/product/ai/ai-studio); [Asana: AI workflow automation](https://asana.com/uses/ai-workflow-automation)
- Third-party: unlimited rules start on Asana Starter; script actions and workflow bundles are Enterprise. — [Work Management Hub: Asana automation rules](https://workmanagementhub.com/asana-automation-rules-setup-guide/)
- ClickUp Super Agents can be triggered by a schedule, an @mention, a task assignment, or an Automation (third-party). — [Work Management Hub: ClickUp Brain 2026](https://workmanagementhub.com/clickup-brain-ai-complete-guide-2026/)

### Inferences
- [HIGH] SprintFlow already has n8n for outbound automations; a minimal in-app rule table (trigger: status change / task created / due date reached; condition: field equals; action: set field, assign, notify WhatsApp, call n8n webhook) would cover the common recipes without building a full engine. Ordered actions and container scope (per project) are the right defaults.
- [HIGH] Outbound webhooks on task events (to n8n) is the cheapest integration surface: one generic webhook replaces many native integrations.
- [MED] Branching (Asana if/else) is useful but can be deferred; AI-step routing (classify incoming form requests by type BE/FE/DB/N8N) is a natural fit for the existing AI endpoint.
- [LOW] Monthly action quotas, portfolio-level rules, script actions: enterprise/pricing artifacts, not needed.

### Gaps
- Could not retrieve full ClickUp trigger and action catalogs (help 403). No verified details on ClickUp/Asana native Slack, email-to-task, or WhatsApp integrations; WhatsApp in particular was not found as a native integration in any of the five tools during this session.
- No details on monday.com automation recipe model ("When X, do Y") gathered this session.

## 5. Goals/OKRs, portfolios, status updates

### Takeaway
Asana Goals are the most developed: goals can update progress automatically from sub-goals (avg % or summed number/currency) or from linked projects (tasks or milestones completed), carry on-track/at-risk/off-track status, and can nag owners on a schedule for updates; this is directly applicable as "sprint goal / quarterly objective" tracking for a small team.

### Cited Findings
- Asana goal progress can be Automatic or Manual; automatic progress can come from sub-goals or projects. From sub-goals, choose percentage (average of sub-goals), numeric total or currency total (sums). — [Asana Product Guide: Progress, Status, and Connecting Work to Goals](https://www2.asana.com/guide/help/premium/goal-progress)
- Limits: up to 100 sub-goals and up to 10 projects or portfolios can be connected to a goal's progress. — [Asana Product Guide: goal progress](https://www2.asana.com/guide/help/premium/goal-progress)
- With projects as source, the goal updates based on the number of tasks or milestones marked complete; a third-party blog lists four sources: sub-goals, a project (all tasks or milestones), specific tasks, or manual. — [Asana Product Guide](https://www2.asana.com/guide/help/premium/goal-progress); [Cirface: Asana goals](https://cirface.com/blog/why-teams-miss-goals)
- Switching from automatic to manual keeps sub-goals connected but they stop contributing to progress. — [Asana Product Guide](https://www2.asana.com/guide/help/premium/goal-progress)
- Goals have a status (on track / at risk / off track); Asana can create a task for the goal owner on a weekly, bi-weekly, monthly, or quarterly cadence prompting a progress update; Asana AI can produce smart status updates. — [Asana Product Guide](https://www2.asana.com/guide/help/premium/goal-progress); [Asana Goals feature page](https://asana.com/features/goals-reporting/goals)
- Asana help guide on planning and managing company goals (hierarchy of company/team goals). — [Asana Help: Plan and manage company goals](https://help.asana.com/s/article/plan-and-manage-company-goals?language=en_US)
- Asana portfolios: Progress tab generates status updates with summary, project status breakdown, and charts; portfolio rules automate status reminders/field updates (plan-gated). — [Asana Forum: portfolio rules](https://forum.asana.com/t/save-time-and-manage-portfolio-workflows-at-scale-with-portfolio-rules/915400)
- Community request (2020 thread) about sub-goal progress feeding parent goals; Asana marked it as launched in the "Features Launched" category. — [Asana Forum: Sub Goal Progress Update](https://forum.asana.com/t/sub-goal-progress-update-main-goal-progress/98719/19)

### Inferences
- [HIGH] SprintFlow sprints already have a "goal" text. Upgrading it to a lightweight goal object (target metric, current value, status on-track/at-risk/off-track, auto-progress = % of linked tasks done) is low effort and matches Asana's simplest automatic mode.
- [HIGH] Scheduled "please update status" nudges: SprintFlow can reuse its n8n WhatsApp scheduler to ping project owners weekly for a 1-line status (on track/at risk/off track + note), which then feeds the portfolio overview and weekly PDF.
- [MED] Quarterly team objectives linked to multiple projects (Asana's projects-as-source) could fit an innovation team's quarterly roadmap; full OKR hierarchies with 100 sub-goals are [LOW].

### Gaps
- ClickUp Goals (targets: number, true/false, currency, task-completion; folders of goals) were not verified this session; official help 403.
- monday.com portfolio (Enterprise) mechanics not retrieved.

## 6. Workload / capacity / resource management

### Takeaway
Every tool defines capacity as a per-person limit in the same unit used for effort (task count, hours, or points) over a period, and flags over-allocation visually (Asana: red line); the effort source is a numeric field (Asana: any numeric custom field; ClickUp: sprint points, task count, or time estimates).

### Cited Findings
- Asana Workload: effort can be hours or points; any numeric custom field can be the effort measure (choose existing from the library or create a new one). — [Asana: Workload with effort and capacity](https://asana.com/inside-asana/workload-effort)
- Asana: set a maximum capacity per team member; exceeding it shows a red line in Workload. — [Asana blog: Ultimate guide to Workload](https://blog.asana.com/2020/11/asana-tips-workload/)
- Asana Workload needs tasks to have assignee, start and due dates and an effort value; filters can surface tasks missing effort (third-party guide). — [gend.co: Asana workload & capacity 2026](https://www.gend.co/blog/how-to-track-workload-in-asana)
- Asana Workload cannot filter by custom field value (community-reported limitation). — [Asana Forum](https://forum.asana.com/t/filter-by-custom-field-value-in-workload-reporting/642127)
- ClickUp Workload view: measure by sprint points, tasks, or time estimates; by day/week/month; capacity setting; trial-only on Free/Core, included from Business up (pricing page, possibly outdated). — [ClickUp Help: Use Workload view](https://help.clickup.com/hc/en-us/articles/6310449699735-Use-Workload-view); [ClickUp pricing](https://clickup.com/pricing)
- ClickUp Workload shows each person's capacity vs estimates over a date range with weekly limits (third-party). — [Morgen: ClickUp review](https://www.morgen.so/blog-posts/clickup-review)
- monday.com Workload View visualizes each member's capacity; workload limits can be defined per user (third-party guide). — [monday.com Support: Project management](https://support.monday.com/hc/en-us/articles/360014437599-Project-management-with-monday-com); [work-management.org: monday for resource management](https://work-management.org/project-management/monday.com-for-resource-management/)
- monday.com Workload help pairs a time-estimate column with time tracking and gives a formula comparing estimate vs tracked time. — [monday.com Support: Resource management with Workload](https://support.monday.com/hc/en-us/articles/360010166559-Resource-management-with-Workload)
- monday AI features "Smart Assigner", "Workload Balancer" and AI demand forecasting are claimed on vendor marketing pages; tier claims disagree and are unverified. — [monday.com: AI capacity planning](https://monday.com/w/use-cases/ai-capacity-planning-software); [monday.com: AI resource management](https://monday.com/w/use-cases/ai-resource-management-software)
- Wrike offers workload charts and resource bookings; Wrike AI surfaces capacity insights and flags at-risk work; one reviewer rates Wrike resource management more robust than monday but less than Float/Resource Guru. — [Wrike resource management](https://www.wrike.com/use-cases/resource-management/); [work-management.org: Wrike review 2026](https://work-management.org/project-management/wrike-review)

### Inferences
- [HIGH] SprintFlow already has estimated hours per task and sprint dates; a per-person "weekly capacity hours" setting (default e.g. 30h) and a sprint-level bar per person (sum of estimates in sprint vs capacity x sprint weeks, red when over) is the minimal Asana-style workload with almost no new data.
- [MED] Optionally spread estimate across task start->due days (as Asana/ClickUp day view does) for a day-level heatmap; only valuable if tasks have start dates.
- [MED] "Tasks missing estimate" filter (Asana tip) is a useful hygiene check, and also improves the "done requires hours" flow.
- [LOW] Wrike-style resource bookings (placeholder roles, booking people to projects before tasks exist) are for agencies/PMOs.

### Gaps
- Asana's official help article on workload (time off handling, how effort is spread across days) returned 404; mechanics of spreading effort across dates not verified.
- Wrike booking mechanics (job roles, booking hours) not fetched in detail.

## 7. Time tracking & timesheets; estimated vs tracked

### Takeaway
ClickUp, monday and Wrike all offer timer + manual entries per task, rolled up into timesheets with manager approval/locking (ClickUp Timesheets hub with approvals; Wrike timesheet review/approve/lock); monday's column allows only one person timing a task at once.

### Cited Findings
- ClickUp Timesheets hub includes personal timesheets, team timesheets and an approvals section (third-party); Timesheets listed as Business-and-up on the pricing page. — [Zenpilot: ClickUp time tracking 2026](https://www.zenpilot.com/blog/clickup-time-tracking/); [ClickUp pricing](https://clickup.com/pricing)
- ClickUp Brain and Super Agents can log time entries with duration, date, billable status and similar details. — [ClickUp Help: Track time on tasks](https://help.clickup.com/hc/en-us/articles/6304106812823-Track-time-on-tasks)
- ClickUp marketing claims Brain can flag missing time entries and unusual workload patterns (vendor claim). — [ClickUp: time tracking for capacity planning](https://clickup.com/p/time-tracking-software/capacity-planning)
- monday.com Time Tracking column: per-item play/pause timer plus manual entry; only one person can track time on a task at a time; Pro and Enterprise only; logged time rolls up to a timesheet view by board or person; a dashboard widget aggregates hours. — [mondaywiki: time tracking guide](https://mondaywiki.com/monday-com-timetracking/); [flowfam: monday time tracking setup](https://flowfam.co/monday-com-time-tracking-setup/); [Stiltsoft](https://stiltsoft.com/blog/how-to-set-up-and-automate-time-tracking-report-in-monday-com/)
- monday.com recommends pairing a time-estimate column with the time tracking column and a formula comparing them. — [monday.com Support: Resource management with Workload](https://support.monday.com/hc/en-us/articles/360010166559-Resource-management-with-Workload)
- Wrike timesheet approvals: managers get an overview of team timesheets and can review, approve, and lock them (prep for billing/payroll); native time tracking/timesheets from the Business plan (review). — [Wrike newsroom: professional services features](https://www.wrike.com/newsroom/wrike-introduces-new-features-to-eliminate-workflow-inefficiencies-for-professional-services-teams/); [Geekflare: Wrike review](https://geekflare.com/software/wrike-review/)

### Inferences
- [HIGH] SprintFlow's "actual hours required on done" is a single-entry model. A light upgrade: optional start/stop timer per task that accumulates into actual hours (multiple entries per user per task), keeping manual override. Supports multi-person tasks (avoid monday's one-timer limitation).
- [HIGH] Estimate-vs-actual variance report per person, per type (BE/FE/DB/N8N) and per difficulty is the key analytic all tools sell; SprintFlow has the data already. It could feed estimate calibration ("FE tasks run 1.4x over estimate").
- [MED] AI-assisted time logging from chat ("log 2h on task X") matches the existing AI endpoint; cheap win.
- [LOW] Timesheet approval/locking and billable flags: for agencies/payroll; not needed internally.

### Gaps
- ClickUp's official mechanics for time estimates per assignee and rollups to parent tasks were not retrieved.
- Asana time tracking (actual time field, Enterprise-level) not covered this session.

## 8. Dependencies, critical path, auto-rescheduling

### Takeaway
Smartsheet has the clearest documented mechanics: dependencies are enabled per sheet, dates auto-calculate from duration and predecessors on a working-day calendar, and Gantt can highlight critical, summary and driving paths; monday supports FS/SS/FF/SF dependency types with Flexible/Strict/No-action responses to changes.

### Cited Findings
- Smartsheet: owners/admins (paid) enable dependencies in Project Settings, choosing the Predecessor and Duration columns (auto-created if missing); entering duration/predecessor auto-populates start/end per the sheet's working-day schedule; changing any two of Start/End/Duration computes the third; formulas are blocked in those columns. — [Smartsheet Help: Activate dependencies](https://help.smartsheet.com/articles/765727-enabling-dependencies-using-predecessors)
- Smartsheet critical path = longest start-to-finish sequence of tasks, computed from start/end, duration and predecessors; displayed in Gantt in red via Show Critical Path; summary path = critical path within a parent and its subtasks; driving path = which predecessors affect a specific task's start. Finish-to-start works best for critical path. — [Smartsheet Help: Display critical, driving and summary paths](https://help.smartsheet.com/articles/1979152-tracking-a-project-s-critical-path); [Smartsheet learning track: Critical, Summary, and Driving Paths](https://help.smartsheet.com/learning-track/smartsheet-advanced/critical-summary-and-driving-paths)
- Smartsheet: parent rows do not roll up % complete when children include milestones (duration 0). — [Smartsheet Help: Activate dependencies](https://help.smartsheet.com/articles/765727-enabling-dependencies-using-predecessors)
- monday.com dependencies: types FS, SS, FF, SF; response modes Flexible, Strict, or No action; Pro plan and up. Automatic critical-path recalculation is a vendor marketing claim not confirmed in support docs. — [monday.com Support: Project management](https://support.monday.com/hc/en-us/articles/360014437599-Project-management-with-monday-com); [monday.com: AI scheduling](https://monday.com/w/use-cases/ai-scheduling-software)

### Inferences
- [MED] SprintFlow's single dependency can stay finish-to-start but should support multiple predecessors (many-to-many table) and a "blocked" indicator when a predecessor is not done; this covers 90% of value for a small team.
- [MED] monday's response-mode idea is a good minimal spec for date shifting: "No action" (default), "Flexible" (shift successor only if overlap), "Strict" (keep the gap). Only worth it if the team plans with dates rather than sprints.
- [LOW] Critical path / driving path, working-day calendars, baselines: valuable for long waterfall projects, low for 1-2 week sprints.

### Gaps
- Asana dependency mechanics (blocked-by/blocking, auto-shift dates on Timeline, dependency limits) and Wrike Gantt auto-scheduling not retrieved (help 404 / not searched within budget).

## 9. Approvals/proofing and docs/wikis

### Takeaway
Approvals exist as workflow primitives (Asana rules can "ask for approvals"; Wrike has task/project approvals, guest approvals, file proofing with markup); ClickUp Docs act as wiki pages with nested subpages attachable to any location.

### Cited Findings
- Asana rules can reassign work, ask for approvals, and add tasks to different projects. — [Asana Rules feature page](https://asana.com/features/workflow-automation/rules)
- Asana AI Studio example flows include human-input and executive-approval steps. — [Asana AI Studio](https://asana.com/product/ai/ai-studio)
- Wrike: built-in markup and review workflows for creative/client review; task and project approvals, guest approvals and file proofing. — [Wrike features](https://www.wrike.com/features/); [work-management.org: Wrike review 2026](https://work-management.org/project-management/wrike-review)
- ClickUp Docs: used for one-page plans or SOPs; pages and subpages form a wiki; a Doc view attaches docs to a Space, Folder or List. — [ClickUp Help: Customizable ClickUp features](https://help.clickup.com/hc/en-us/articles/9559764679831-Customizable-ClickUp-features)

### Inferences
- [MED] For SprintFlow, the "testing" status is effectively a review gate. A lightweight approval (reviewer field + approve/request-changes, required before testing -> done) gives Asana-style approvals without a proofing engine.
- [MED] A per-project markdown "doc/wiki" tab (decisions, architecture notes, n8n flow docs) is cheap with Supabase and keeps context near tasks; real-time collaborative editing is [LOW].
- [LOW] File proofing with annotations (Wrike) is for creative teams.

### Gaps
- Asana's "approval" task type mechanics (Approve / Request changes / Reject buttons) and monday docs (monday Workdocs) not verified with sources this session.

## 10. AI features (2025-2026)

### Takeaway
The market moved from "AI writes summaries" to agents: Asana AI Teammates (Sept 2025; 30+ prebuilt agents reading/writing across 10+ apps, governed by existing permissions) and AI Studio (no-code AI workflow steps), ClickUp Brain + Super Agents (triggered by schedule/@mention/assignment/automation, action logs, human approval) plus AI Fields, and Wrike AI agents for risk monitoring and resource assignment; all are metered by credits or add-ons.

### Cited Findings
- Asana AI Teammates announced 2025-09-25 as collaborative agents with org-wide work context; 30+ prebuilt teammates "no prompt engineering needed"; search/read/write across 10+ apps (Gmail, Slack, HubSpot, Databricks); must be explicitly added to private projects/tasks; shareable to specific people; Asana says customer data is not used to train models. — [Asana press release](https://asana.com/sv/press/releases/pr/asana-announces-new-ai-teammates-collaborative-agents-that-deliver-results.md); [Asana AI Teammates](https://asana.com/product/ai/ai-teammates); [Asana Help: AI teammates](https://help.asana.com/s/article/ai-teammates)
- Asana packaging conflicts: some pages say AI Studio Basic, AI Teammates and Asana Dash are included in all paid plans; the press release says add-on; another page says beta with GA planned in Q1 FY2027. — [Asana AI product page](https://asana.com/product/ai); [Asana AI Teammates overview (pl)](https://asana.com/pl/resources/ai-teammates-overview)
- Asana "Dash" routes work to the right AI Teammate and surfaces next steps from meetings, Slack and email. — [Asana AI product page](https://asana.com/product/ai.md)
- Computerworld coverage of Asana putting AI teammate agents to work. — [Computerworld](https://www.computerworld.com/article/4063082/asana-puts-ai-teammate-agents-to-work.html)
- Asana AI Studio: AI steps check, classify, route; builds workflow from plain-language description; admin must enable for Advanced (annual)/Enterprise/Enterprise+ (third-party); AI Teammates can draft rules for human review. — [Asana AI Studio](https://asana.com/product/ai/ai-studio); [Work Management Hub: Asana AI Studio 2026](https://workmanagementhub.com/asana-ai-studio-complete-guide-2026/); [Asana release notes](https://help.asana.com/s/article/release-notes?language=en_US)
- ClickUp: Brain is the base AI layer; Super Agents are AI "coworkers" on top of Brain, triggered by schedule, @mention, assignment or Automation, logging every action and able to ask for human approval; older Autopilot Agents (bound to one location, fixed triggers/conditions) reportedly had creation deprecated Dec 2025; AI Fields auto-fill custom fields (summary, sentiment, category). Runs draw from a credit pool (estimate: 100-300 credits per agent run, ~10 per AI Field), Brain chat outside the meter (third-party). — [ClickUp Help: What are ClickUp AI tools?](https://help.clickup.com/hc/en-us/articles/33032484272023-What-are-ClickUp-AI-tools); [ClickUp Help: Brain AI add-ons](https://help.clickup.com/hc/en-us/articles/40085008147863-Which-features-are-included-with-the-Brain-AI-add-ons); [Zenpilot: ClickUp AI guide 2026](https://www.zenpilot.com/clickup-ai/); [Work Management Hub: ClickUp Brain 2026](https://workmanagementhub.com/clickup-brain-ai-complete-guide-2026/)
- ClickUp Brain / Super Agents can log time entries. — [ClickUp Help: Track time on tasks](https://help.clickup.com/hc/en-us/articles/6304106812823-Track-time-on-tasks)
- Wrike AI operates under the same roles/permissions; every AI action is logged and auditable; agents for risk monitoring and resource assignment (vendor; "10 hours/week saved" is unverified). — [Wrike homepage](https://www.wrike.com/); [Wrike features](https://www.wrike.com/features/)
- monday.com AI: "monday agents" and "monday sidekick", Smart Assigner, Workload Balancer, AI demand forecasting (vendor marketing; tiers inconsistent; auto-rebalancing unverified). — [monday.com: AI scheduling](https://monday.com/w/use-cases/ai-scheduling-software); [monday.com: AI capacity planning](https://monday.com/w/use-cases/ai-capacity-planning-software)

### Inferences
- [HIGH] SprintFlow's AI endpoint (create/update tasks) is already the core of an "agent". Highest-value small-team AI features, all achievable with it: (1) auto-draft the weekly status/portfolio summary and sprint retro from data; (2) classify incoming form/WhatsApp requests into type/priority (AI Studio "classify/route"); (3) "AI Field" style auto-summary of long task comment threads; (4) flag risk: tasks in progress far over estimate or blocked predecessors.
- [HIGH] Adopt the governance patterns: AI actions logged in activity history as an "AI" actor, respect same permissions, and require human confirmation for destructive/bulk changes (all three vendors emphasize this).
- [LOW] Multi-agent marketplaces, credit metering, cross-app agents: enterprise packaging.

### Gaps
- Concrete monday AI and Wrike AI feature mechanics come only from vendor marketing; no independent verification.
- ClickUp official AI help pages were not readable in full (403), so feature names are from third parties.

## 11. Common criticisms a small-team tool should avoid

### Takeaway
ClickUp is the cautionary example: reviewers consistently cite a steep learning curve (weeks to productivity), lag on large workspaces/dashboards, and decision fatigue from the Spaces/Folders/Lists/fields/views/automations hierarchy; plan-gating and metering (automation quotas, AI credits) add friction across all five tools.

### Cited Findings
- G2 logs nearly 1,650 mentions of ClickUp learning difficulties (2025); estimates of 2-3 weeks to become productive and 4-6 weeks before it feels routine. — [Tech Vault AI: ClickUp review 2026](https://www.techvaultai.com/saas-tools/clickup-review-2026); [G2: ClickUp pros and cons](https://www.g2.com/products/clickup/reviews?qs=pros-and-cons)
- ClickUp users report lag on large projects; dashboards can take 30+ seconds to render in large workspaces; ClickUp is faster than in 2023 but "not as snappy as Linear or even Asana"; reliability improved since 2023-2024 outage period. — [get-alfred.ai: Is ClickUp worth it](https://get-alfred.ai/blog/is-clickup-worth-it); [b2bbrief: ClickUp review 2026](https://b2bbrief.com/reviews/clickup-review/); [thebusinessdive: ClickUp review](https://thebusinessdive.com/clickup-review)
- Flexibility "creates decision fatigue"; new users "buried" under Spaces, Folders, Lists, fields, views, automations. — [dversum: ClickUp review 2026](https://dversum.com/blog/clickup-review-2026); [Capterra ClickUp reviews](https://www.capterra.com/p/158833/ClickUp/reviews/)
- ClickUp Sprints pitfalls: rollover only on explicit completion, settings not retroactive, carried-over points re-entered manually. — [Work Management Hub](https://workmanagementhub.com/clickup-sprints-not-working-fix-2026/); [Upsys Consulting](https://www.upsys-consulting.com/en/blog/agile-scrum-project-management-clickup)
- ClickUp automation actions are capped monthly; exceeding pauses all automations for the month. — [ClickUp Help: Automations overview](https://help.clickup.com/hc/en-us/articles/6312102752791-Automations-overview)
- monday time tracking allows only one person to time a task at once. — [flowfam](https://flowfam.co/monday-com-time-tracking-setup/)
- Smartsheet dependencies disable formulas in date/duration columns and break % complete rollup with milestones. — [Smartsheet Help](https://help.smartsheet.com/articles/765727-enabling-dependencies-using-predecessors)
- Asana Workload can't filter by custom field value. — [Asana Forum](https://forum.asana.com/t/filter-by-custom-field-value-in-workload-reporting/642127)

### Inferences
- For SprintFlow: keep one flat hierarchy (project -> sprint -> task), opinionated defaults (fixed status groups, hours as the single effort unit), fixed dashboards with fast queries, and no quotas. Add configurability only where the team repeatedly asks.
- Make sprint close explicit but guided (a modal that lists unfinished tasks and rolls them over with their estimates preserved) to avoid ClickUp's rollover pitfalls.
- Consistent unit: SprintFlow uses hours for estimate, actual, workload and velocity; avoid mixing points and hours (ClickUp/Asana let each feature pick its own unit, a source of confusion).

### Gaps
- No quantitative performance benchmarks found (only user sentiment). Criticisms for Asana, monday, Wrike, Smartsheet (pricing per seat minimums, enterprise focus) not researched within budget.
