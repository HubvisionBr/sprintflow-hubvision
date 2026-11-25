# Planning, collaboration, docs and personal productivity tools: functional inventory for SprintFlow (state 2025-2026)

Scope: Trello, Notion, Basecamp, Todoist, Miro, FigJam, Productboard, Aha!, Confluence, Easy Agile. Focus is on features that complement an agile task tool. Each section ends with a value estimate for SprintFlow, an internal React+Supabase tool used by a 5-10 person innovation team. SprintFlow already has projects, sprints, tasks, retro/velocity, gamification, n8n/WhatsApp reports and an AI task endpoint.
Research budget note: about 20 tool calls. Some official help pages returned 404 or redirects (Trello "what-is-butler", Todoist Karma article, Productboard RICE glossary), so some details come from search-result summaries of official help pages, not from full-page reads. Those cases are flagged.

## Trello: Butler automation, power-ups, card aging, simplicity patterns

### Takeaway
Trello's automation splits into five types: event-driven rules, on-demand card buttons and board buttons, scheduled "calendar" commands, and due-date commands. Every type has hard caps (20 actions per run, 20 enabled buttons of each kind) and monthly run quotas pooled across the workspace. Card Aging turns inactivity into a visual signal: cards fade instead of triggering alerts.

### Cited Findings
- Trello lists five automation types: rules, card buttons, board buttons, calendar commands and due date commands. Calendar commands run at set intervals, and due date commands run around approaching or past due dates. Newer Atlassian docs call them "scheduled" and "due date" automations, and due-date automations must be created from the Automation directory. — [Trello Automation overview](https://support.atlassian.com/trello/docs/automation-overview/); [Trello guide: automate anything](https://trello.com/guide/automate-anything)
- Card buttons appear on the back of every card and run card-level workflows, for example adding a label or joining the card. Board buttons appear above the board and run board-level workflows, such as sorting cards or creating lists. — [Trello guide: automate anything](https://trello.com/guide/automate-anything)
- Community reports say board buttons and scheduled automations offer fewer actions than card buttons and have no "for each card" looping. — [Atlassian Community](https://community.atlassian.com/forums/Trello-questions/Missing-Cascade-Options-in-Board-Buttons-and-Scheduled/qaq-p/2990610)
- Limits:
  - One automation run can perform at most 20 actions/operations, on all plans.
  - At most 20 card buttons and 20 board buttons can be enabled at once.
  - Run and operation quotas are pooled across all boards in a workspace and reset on the 1st of each month at midnight GMT. Paid plans get larger quotas.
  - There is an unpublished per-minute run cap and a cap on how many cards one run can affect.
  - The send-email action allows at most 50 recipients.
  - Source: [Trello Automation quotas and limits](https://support.atlassian.com/trello/docs/butler-quotas-and-limits/)
- Card Aging power-up:
  - Cards that go untouched become more transparent over time. "Pirate" mode makes them look torn and yellowed instead.
  - A card can be marked "Evergreen" so it never ages.
  - The steps are fixed at roughly 1, 2 and 4 weeks and cannot be configured. Moving a card within a list resets its age.
  - Users asked for per-list exemptions.
  - Sources: [Trello support: Use the Card Aging Power-Up](https://support.atlassian.com/trello/docs/using-the-card-aging-power-up); [Atlassian Community request](https://community.atlassian.com/forums/Trello-questions/Card-aging-power-up-Is-there-a-way-to-change-the-dates-at-which/qaq-p/1434932)
- In 2023 Atlassian announced it would sunset Card Aging and replace it with activity filters. After community pushback it said the power-up would stay. — [Atlassian Community: saying goodbye to Card Aging](https://community.atlassian.com/t5/Trello-articles/A-new-way-to-filter-Trello-cards-saying-goodbye-to-the-Card/ba-p/2374997)

### Inferences
- **High value for SprintFlow: "stale task" fading.** Tasks in in_progress or testing that have no activity for N days could fade or get a badge. SprintFlow already has an activity history, so this can be computed with no new data. The backlash over removing Card Aging suggests users value passive staleness cues.
- **Medium value: user-defined card buttons.** One-click macros on a task are a cheap pattern, for example "Move to testing + assign QA + comment". SprintFlow already has n8n, so scheduled commands overlap with what n8n covers. A light in-app "rule" layer is only worth building if non-technical members need to create automations themselves.
- **Lesson from the caps:** Trello limits its automations hard (20 actions per run, monthly quotas). Any in-app automation in SprintFlow should be bounded the same way to avoid runaway loops.

### Gaps
- The official "What is Butler" page returned 404. I did not get exact monthly quota numbers per plan for 2025-2026.
- I did not research Trello's 2024-2025 Inbox/Planner (personal capture) features in depth.

## Notion: relational databases, rollups, linked views, Projects + Sprints, docs-task linking, Notion AI

### Takeaway
Notion Projects is three databases (Projects, Tasks, Sprints) connected by relations. Sprints get a status (Current/Past/Future), a progress ring, a Backlog view and a "Complete sprint" dialog that rolls unfinished work over. Docs and meeting notes link to tasks through relation and rollup properties. Since Notion 3.0 (Sept 2025), AI Agents can build and fill databases, and AI autofill can extract to-dos from meeting notes.

### Cited Findings
- Sprint setup:
  - Turning on sprints, from the "Projects, tasks, and sprints" template or on an existing Tasks database, creates a third Sprints database linked to Tasks by a relation, plus a Sprint board in the sidebar.
  - Each sprint has start and end dates, a "Planning notes" toggle, a "Sprint status" (Current, Past or Future) and a progress ring showing the percentage of tasks done.
  - Source: [Notion: Sprints, simplified](https://www.notion.com/help/guides/sprints-simplified-notions-sprint-tracking-system)
- Sprint board views:
  - A sprint planning view with the Backlog, meaning incomplete tasks that have no sprint.
  - A Current view, which is a kanban grouped by status.
  - A timeline view of the Sprints database.
  - Tasks are assigned by setting the Sprint property, or by multi-selecting tasks and dragging them into a sprint.
  - Source: [Notion: Sprints, simplified](https://www.notion.com/help/guides/sprints-simplified-notions-sprint-tracking-system); [Notion: sprint planning guide](https://www.notion.com/help/guides/product-engineering-notion-sprint-planning)
- "Complete sprint" dialog:
  - Sets the next sprint's dates and asks whether incomplete tasks move to the next sprint, go back to the backlog or stay in the current sprint.
  - The finished sprint becomes Past and the next one becomes Current.
  - An "automated sprints" option completes and creates sprints automatically, with a default sprint length and start day.
  - Source: [Notion: Sprints, simplified](https://www.notion.com/help/guides/sprints-simplified-notions-sprint-tracking-system)
- One Notion guide says the sprints feature was "public beta". Its current label is unconfirmed. GitHub integration shows PR status on tasks. — [Notion: sprint planning guide](https://www.notion.com/help/guides/product-engineering-notion-sprint-planning)
- Meeting notes kept in a database can be tied to projects, tasks or people with Relation and Rollup properties. — [Notion: AI Meeting Notes guide](https://www.notion.com/help/guides/preserve-perfect-meeting-memory-with-ai-meeting-notes); [Notion: Using relation & rollup properties](https://www.notion.com/fi/help/guides/using-relation-and-rollup-properties)
- An AI autofill property on a Meetings database can pull potential to-dos out of finished notes and flag unresolved items. AI Meeting Notes requires the Business or Enterprise plan. — [Notion AI Meeting Notes help](https://www.notion.com/help/ai-meeting-notes); [Notion: 5 AI prompts for databases](https://www.notion.com/id/help/guides/5-ai-prompts-to-surface-fresh-insights-from-your-databases)
- Notion 3.0 (release page dated Sept 18, 2025) centers on Agents:
  - Agents can create docs, build structured databases (example: compiling customer feedback from several tools) and run multi-step workflows.
  - AI writes database formulas from plain language.
  - Database rows can have their own page-level permissions.
  - Custom Agents that run on a schedule or on triggers were announced as "coming soon".
  - Source: [Notion 3.0 release notes](https://notion.com/releases/2025-09-18); [Notion blog: Introducing Notion 3.0](https://www.notion.com/blog/introducing-notion-3-0)

### Inferences
- **High value for SprintFlow: an explicit "Complete sprint" ritual.** The dialog asks where each unfinished task goes (next sprint, backlog, stay) and auto-creates the next sprint with a default length and start day. SprintFlow has sprints with dates, so the rollover step could feed the existing retro/velocity view, which would capture carry-over as a metric.
- **High value: a Backlog = "no sprint" view plus multi-select drag into a sprint.** This is cheap to build and fits the existing statuses.
- **Medium-high value: lightweight docs linked to work.** A per-sprint "planning notes" field, plus meeting notes or decision records related to projects and tasks, would cover most of what a 5-10 person team needs without a full wiki.
- **Medium value: AI extraction of tasks from notes.** SprintFlow already has an AI endpoint that creates tasks. "Paste meeting notes, get proposed tasks to confirm" is a natural extension that copies Notion's AI autofill use case.

### Gaps
- I did not confirm whether Notion Sprints still carries a "beta" label in 2026. Native sprint burndown/velocity charts were not described in the sources found.
- I did not verify whether Custom Agents shipped after Sept 2025 or their pricing.

## Basecamp: Hill Charts, Automatic Check-ins, Message Board, Shape Up, Lineup

### Takeaway
Basecamp swaps percent-complete for Hill Charts: each scope is a dot that is dragged uphill while the work is still being figured out and downhill while it is being executed. It swaps standups for Automatic Check-ins, which are scheduled questions with answers collected in one place. Planning runs on Shape Up: fixed 6-week cycles, a 2-week cool-down, an "appetite" instead of estimates, and a "circuit breaker" instead of extensions. Basecamp 5 (2026) adds personal tools (My Bar, Bubble Up) and AI-agent/CLI access.

### Cited Findings
- Hill Charts:
  - Each dot is a "scope", a part of the project that can be built and finished on its own, with its own color.
  - Uphill means unknowns remain and the approach is still being worked out. Downhill means unknowns are solved and only execution is left.
  - People closest to the work drag the dots, and every update is logged.
  - Past snapshots can be compared to see how long a scope sat at each stage.
  - Source: [Shape Up ch. 13: Show Progress](https://basecamp.com/shapeup/3.4-chapter-13)
- Shape Up's case against task counts and percent-complete:
  - To-do lists grow as work reveals new tasks.
  - Estimates can't express uncertainty.
  - A dot that doesn't move is "effectively a raised hand" that something is stuck.
  - A stuck scope often bundles parts that move at different speeds and should be split.
  - The riskiest scopes should go uphill first.
  - Source: [Shape Up ch. 13](https://basecamp.com/shapeup/3.4-chapter-13)
- Automatic Check-ins:
  - A recurring question is sent on a schedule, for example "What are you working on this week?" every Monday at 9am, and answers are stored in one place.
  - Questions can run daily, weekly or monthly, go to the whole team or specific people, and be sent at a chosen time of day.
  - Answers are rolled up in digest form.
  - Sources: [Basecamp: Check-ins feature](https://basecamp.com/features/checkins); [Basecamp: Automatic check-ins](https://basecamp.com/features/automatic-check-ins)
- At launch, check-ins could only be scheduled every day or on Monday/Friday. Later any day and time became possible. — [Signal v. Noise: Flexible Automatic Check-ins](https://signalvnoise.com/svn3/new-in-basecamp-3-flexible-automatic-check-ins/)
- Practitioner use: Postmark/Wildbit ran one daily question for marketing and one end-of-week question to cut meetings. — [Wildbit: fewer meetings with automated check-ins](https://wildbit.com/blog/fewer-meetings-courtesy-of-automated-check-ins)
- Shape Up cycles:
  - Work runs in 6-week cycles followed by a 2-week cool-down with no scheduled project work. Cool-down is for bugs, exploration and the betting table.
  - The betting table picks from a few shaped pitches. There is no backlog or grooming.
  - "Appetite" is the time the team is willing to spend, which is different from an estimate.
  - "Circuit breaker": unfinished projects don't get extended by default and must be reshaped and re-bet.
  - Most bugs wait for cool-down, and there is an annual "bug smash".
  - Source: [Shape Up ch. 8: The Betting Table](https://basecamp.com/shapeup/2.2-chapter-08)
- The Lineup plots projects that have start and end dates on a company timeline. "Markers" highlight company-wide dates such as quarter end or holidays, and "time travel" lets you look ahead. — [37signals update: Time travel and Markers in the Lineup](https://updates.37signals.com/post/new-in-basecamp-time-travel-in-the-lineup-24-hour-clock-and-more); [Basecamp: Lineup](https://basecamp.com/features/lineup)
- Basecamp 5 (2026):
  - My Bar: your tasks, events, bookmarks and My Notes, available from anywhere.
  - Bubble Up: snooze notifications or posts so they resurface later.
  - Co-editing of drafts, voice notes, loose to-dos and subtasks.
  - A "Revamped activity" view grouped by topic and filterable by project or person.
  - An updated API, a new CLI and "Skills and AI agent support" (Claude, ChatGPT, Codex, Cursor named).
  - Core tools carried over: Message Boards, Hill Charts, Card Tables, Campfire, Automatic Check-ins, Lineup, Reports.
  - Source: [Basecamp 5: What's new](https://basecamp.com/new)

### Inferences
- **Very high value for SprintFlow: Automatic Check-ins.** n8n and WhatsApp scheduling already exist. A configurable question (daily or weekly, chosen people, chosen time), with answers collected in-app or by WhatsApp reply and shown as a digest on the sprint or project, would close the loop between the existing outbound reports and inbound team input. It would also give managers qualitative context next to metrics. For 5-10 people this replaces a standup at almost no cost.
- **High value: a Hill Chart per project or sprint goal.** SprintFlow tracks statuses and hours. A hill position per project or epic, with history, would show uncertainty that task counts hide, which matters especially for innovation work with unknowns. It could live on the portfolio overview. Cost is low: one 0-100 position per scope plus a snapshot table.
- **Medium value: Shape Up elements.**
  - "Appetite" per project, as a time budget, compared with actual hours, which SprintFlow already tracks.
  - Cool-down periods between sprints.
  - The "circuit breaker" mindset in sprint rollover.
  - A full Shape Up switch is unlikely to suit a team already running sprints. Borrow the concepts instead.
- **Medium value: a Lineup-style timeline** with markers for holidays and deadlines in the portfolio view.
- **Low-medium value: a message board** of announcements per project. WhatsApp already serves as the team channel.

### Gaps
- I couldn't fetch the detailed Basecamp help page for check-ins: the URL redirected to the legacy Basecamp 2 help. I did not confirm notification and reminder behavior for unanswered check-ins, or comments/boosts on answers.
- I found no sources on how Basecamp Reports interact with Hill Chart history.

## Todoist: natural-language quick add, Karma, recurring tasks, personal "my tasks" UX

### Takeaway
Todoist's personal UX rests on Quick Add, which parses dates (including complex recurrences) inline as you type. Two recurrence modes exist: "every" repeats from the scheduled date and "every!" repeats from the completion date. Deadlines are separate from scheduled dates. Karma gamifies with points, daily and weekly goals and streaks, and offers several pressure valves: vacation mode, days off, support-restored streaks and a full off switch.

### Cited Findings
- Smart Quick Add recognizes a date typed in the task name, highlights it and applies it on save. It handles complex patterns such as "every 3rd Tuesday starting Aug 29 ending in 6 months". Dates in Czech and Turkish are not yet supported. — [Todoist: Introduction to dates and time](https://todoist.com/help/articles/205325931); [Todoist: Introduction to recurring dates](https://www.todoist.com/help/articles/introduction-to-recurring-dates-YUYVJJAV)
- Recurrence rules:
  - "every" repeats from the original date. "every!" repeats from the completion date, so "every! 3 months" completed Jan 20 gives Apr 20.
  - Only one "every" pattern is allowed per task.
  - If an "every" task is completed so late that its next date has also passed, Todoist jumps to a future date instead of creating another overdue one.
  - Source: [Todoist: Introduction to recurring dates](https://www.todoist.com/help/articles/introduction-to-recurring-dates-YUYVJJAV)
- Deadlines (Pro plan) are separate from the scheduled date. A recurring "do" date can be paired with a fixed deadline, and the deadline stays visible while the do-date moves. — [Todoist: recurring dates](https://www.todoist.com/help/articles/introduction-to-recurring-dates-YUYVJJAV)
- Karma basics:
  - Points come from adding tasks, completing them on time and keeping streaks of met goals.
  - Default goals are 5 tasks per day and 25 per week, editable in Productivity settings.
  - Goals are checked each time a task is completed, so lowering the goal mid-day without completing another task can still break the streak.
  - Source: [Todoist: Introduction to Karma](https://todoist.com/help/articles/introduction-to-karma) (summarized via search result; full page fetch failed)
- Karma pressure valves:
  - Vacation mode freezes Karma and streaks.
  - Specific weekdays can be set as "days off".
  - Support can restore only the most recently broken streak, at most 3 times per account.
  - Karma can be turned off completely in Settings > Productivity.
  - Sources: [Todoist: vacation mode](https://todoist.com/help/articles/turn-on-or-off-vacation-mode-in-todoist-pAQmRp); [Todoist: Introduction to Karma](https://todoist.com/help/articles/introduction-to-karma); [Todoist: Productivity view](https://todoist.com/help/articles/360000410829)

### Inferences
- **High value for SprintFlow: a personal "My tasks" view** with Today/Upcoming groupings across projects, which is the pattern Basecamp 5's My Bar also adopted. Quick Add with lightweight parsing would make capture faster, for example "Fix login !high #FE @pedro tomorrow". SprintFlow's AI endpoint could act as the parser, though local regex is cheaper and faster for dates and tags.
- **Medium value: separate "planned date" from "deadline".** SprintFlow tasks sit inside sprints with dates. Splitting a personal "do" date from a hard deadline helps individuals plan within a sprint.
- **Medium value: completion-based recurrence ("every!").** It suits recurring ops chores such as n8n maintenance or weekly report checks. It is low priority for a sprint tool.
- **Gamification lesson:** Todoist pairs points and streaks with opt-outs (vacation, days off, disable) and streak repair. SprintFlow's trophies, hall of fame and per-sprint competition would benefit from the same: pause during vacation or sick days, and per-user opt-out from public rankings. Without these, streak mechanics punish legitimate absence.

### Gaps
- I did not obtain an official source for Karma level names and thresholds, or for exact negative-point rules. TechRepublic lists level thresholds that differ from Todoist's pages, per a search summary, so they are left unverified.
- Today/Upcoming view mechanics (drag to reschedule, overdue rollover) were not fetched from official docs.

## Miro / FigJam: retrospective templates, voting, timers, story mapping, Jira sync

### Takeaway
Whiteboard retros rely on a few facilitation primitives: a shared timer, voting sessions with a fixed vote budget and time limit, and converting sticky notes into tracked issues (Miro to Jira/Azure DevOps). FigJam has a shared timer, but anonymous voting is a long-standing unmet request. Dedicated tools like Parabol advertise anonymous voting as a way to avoid anchoring.

### Cited Findings
- Miro's retro timer can be paused or extended. Its voting tool lets the facilitator set votes per person and voting duration. — [Miro: Run retrospectives (Rob Hopps)](https://miro.com/blog/run-retrospectives/); [Miro: Agile retrospective](https://miro.com/agile/retrospective)
- In Miro, sticky notes can become Jira Cards. Teams assign cards to teammates and sync them to Jira or Azure DevOps, and a Jira admin must connect Miro first. — [Miro: Agile retrospective](https://miro.com/agile/retrospective); [Miro: Agile Team Events With Jira](https://miro.com/miroverse/agile-team-events-with-jira)
- Miro markets AI that "turns retro notes into Jira tasks" with one prompt. — [Miro: AI sprint planning](https://miro.com/ai/ai-sprint-planning/)
- Miro has a "classic retro + sprint rating" template, a retro combined with a team rating of the sprint. — [Miro template](https://miro.com/templates/classic-retro-sprint-rating-template/)
- FigJam's timer starts, stops and pauses for everyone in the file. — [Figma forum: Launched timer](https://forum.figma.com/archive-21/launched-add-a-timer-countdown-13797); [Figma: Step-by-step retros guide](https://www.figma.com/blog/a-step-by-step-guide-to-using-figma-for-retrospectives/)
- FigJam users requested anonymous voting stickies and say they use another app for anonymous votes. I found no official doc of anonymous voting in FigJam. — [Figma forum: Anonymous voting stickies](https://forum.figma.com/t/anonymous-voting-stickies/86393)
- Parabol, a competitor, markets anonymous voting as preventing anchoring and bias. Mural's retro template includes an anonymous voting section. — [Parabol: retrospectives](https://parabol.co/agile/retrospectives); [Mural: team retrospective](https://mural.co/templates/team-retrospective)

### Inferences
- **High value for SprintFlow: a structured retro board in the existing retrospective view.**
  - Formats: Start/Stop/Continue, 4Ls, Mad/Sad/Glad.
  - Anonymous card entry until reveal.
  - Dot voting with N votes per person.
  - A shared timer.
  - One click to turn a card into a SprintFlow task, as an action item linked to the next sprint.
  - For 5-10 people, anonymity matters because hierarchy is visible.
  - Combining it with the existing velocity/health data gives an evidence-based retro.
- **Medium value: a sprint rating (1-5 mood or score)** as a time-series health metric beside velocity.
- **Low value:** full whiteboarding and story-mapping canvases. Building them is costly. Linking out to Miro or FigJam is enough.

### Gaps
- I did not fetch help.miro.com pages on private mode or hidden voting, or the exact Miro-Jira two-way sync semantics.
- I did not confirm FigJam's current (2025-2026) voting feature set from official help.

## Productboard / Aha!: feedback inbox, prioritization frameworks, roadmaps, idea portals

### Takeaway
Both tools capture feedback or ideas first, link them to features, and then score features by value against effort.
- Productboard uses a User Impact Score: an auto-calculated, importance-weighted count of linked feedback, shown on a value/effort matrix. Its AI insights layer (Pulse) has since been folded into "Spark".
- Aha! Ideas uses portals for submission and voting, plus a configurable product-value scorecard. Portal votes can feed the scorecard, and scores carry over when an idea is promoted to the roadmap.

### Cited Findings
- Productboard prioritization:
  - The User Impact Score is "an auto-calculated score that surfaces your top-requested feature ideas". It quantifies "how many people have which needs, weighted by importance".
  - A prioritization matrix shows the value/effort trade-off for each feature.
  - Sources: [Productboard: best practices for prioritization](https://www.productboard.com/blog/best-practices-for-better-product-feature-prioritization/); [Productboard: organizing ideas by user need](https://www.productboard.com/blog/the-case-for-organizing-feature-ideas-by-user-need/); [Productboard: feature prioritization matrix](https://www.productboard.com/feature-prioritization-matrix/)
- Productboard Pulse:
  - Launched Oct 2024 as AI voice-of-customer: AI-generated topics tracked over time, enriched with customer account data, AI summaries and search, and insight reports with citations to source feedback.
  - A Productboard support article says Pulse is "not available for purchase at this time" and its capabilities move into Productboard Spark. Marketing pages still present it as live, so the sources conflict.
  - Sources: [Productboard support: Productboard Pulse](https://support.productboard.com/hc/en-us/articles/34626825281171); [Productboard support: Generate insight reports](https://support.productboard.com/hc/en-us/articles/34627982878483); [CIO Dive press release Oct 2024](https://www.ciodive.com/press-release/20241028-productboard-launches-ai-powered-productboard-pulse-to-integrate-voice-of-c-1/)
- Third-party review: Productboard AI auto-tags incoming notes, summarizes feedback clusters and surfaces themes. — [DEV Community review](https://dev.to/pickuma/productboards-ai-features-reviewed-do-they-actually-help-you-prioritize-31e3)
- Aha! product value scorecard:
  - Ranks ideas by weighing impact, importance and strategic alignment against implementation effort.
  - The default formula is a weighted sum of population, need and strategy, multiplied by a confidence factor, with effort subtracted.
  - Portal vote counts can serve as the "population" input, and effort can come from estimates or t-shirt sizes.
  - Source: [Aha! Ideas: Scorecards](https://www.aha.io/support/ideas/ideas/customizations/create-aha-scorecards/content-only); [Aha!: product value score](https://www.aha.io/support/suite/suite/introduction/product-value-score-introduction)
- Aha! Prioritization page:
  - Filter by idea status (new ideas default to "Needs review"), category and vote count.
  - Add reference columns, such as "Idea votes organization revenue" via Salesforce on the Advanced plan.
  - Sort by product value, then drag to re-rank.
  - "Priority limit lines" draw MoSCoW-style cut-offs.
  - Views can be saved and shared.
  - Scores carry over when an idea is promoted to Aha! Roadmaps.
  - Source: [Aha! Ideas: Prioritize ideas](https://support.aha.io/aha-ideas/getting-started/how-to/prioritize-ideas)
- Aha! scorecard limitation: users report a scorecard holds one score per idea, so multiple stakeholders can't score independently. One user used an external form to combine scores. — [Aha! ideas portal request](https://big.ideas.aha.io/ideas/APP-I-991); [Aha! ideas portal request](https://big.ideas.aha.io/ideas/A-I-9003)
- Aha! offers automated scorecard metrics, where scorecard inputs update from data automatically. — [Aha! blog: Automatically update scorecard metrics](https://www.aha.io/blog/automatically-update-scorecard-metrics)

### Inferences
- **High value for SprintFlow: an "Ideas / Intake" inbox.**
  - Anyone (team, managers, possibly via WhatsApp/n8n) submits an idea or feedback.
  - Ideas get statuses (needs review, under consideration, accepted to backlog, declined).
  - Votes are allowed.
  - An accepted idea is "promoted" into a project or backlog task with the link kept.
  - For an innovation team this is the missing front of the funnel before the backlog.
- **High value: a simple value/effort score on backlog items.** SprintFlow already has priority and difficulty. Adding "value" (or RICE: Reach, Impact, Confidence, Effort) and plotting a value vs. difficulty matrix is cheap. Note Aha!'s single-score limitation and let each member score independently, then average. That is easy in Supabase and differentiates.
- **Medium value: a Now/Next/Later roadmap** over projects, derived from status and dates on the portfolio overview.
- **Low value:** enterprise items such as public portals, revenue-weighted votes and CRM integration.

### Gaps
- The Productboard RICE glossary page returned 404. I did not confirm whether Productboard ships a native RICE formula field, or the exact inputs of the User Impact Score (which feedback importance levels and weights).
- I did not find official Productboard docs for a now/next/later roadmap layout, or Aha! release-based roadmap mechanics. Both remain unverified.
- I did not fetch Aha! portal mechanics (proxy votes, merging, subscriber notifications on status change).

## Confluence: docs linked to Jira, templates (decision log, retrospective, meeting notes)

### Takeaway
Confluence connects documentation and work in three ways: blueprint templates (Retrospective, Decisions, Meeting notes), the Jira issues macro and Smart Links (live issue or dashboard embeds), and a space-level Decision log/report that collects decisions.

### Cited Findings
- The Decisions blueprint creates a decision log page for the space when the first decision page is saved, and the log lists every decision. The Decision report macro consolidates decisions across a space with filters. — [Confluence: Decisions Blueprint](https://confluence.atlassian.com/doc/decisions-blueprint-339739406.html); [Atlassian Community](https://community.atlassian.com/forums/Jira-Cloud-Admins-discussions/Best-practice-for-tracking-key-decisions-and-major-changes-in/m-p/3195082)
- Confluence has a Retrospective blueprint, and the global template can be edited so every retro automatically embeds a Jira issues macro. — [Confluence: Retrospective Blueprint](https://confluence.atlassian.com/display/DOC/Retrospective+Blueprint); [Atlassian Community](https://community.atlassian.com/t5/Jira-questions/Can-I-create-Jira-issue-in-the-Retrospective-Confluence/qaq-p/1532218)
- Smart Links can embed Jira dashboards with velocity and burndown in a retro page. Pasting a Confluence URL into a Jira work item creates a Smart Link with page context. — [Atlassian blog: sprint retros with Confluence and Jira](https://www.atlassian.com/blog/confluence/effective-sprint-retros-with-confluence-and-jira)
- Community posts conflict on whether the Jira macro in an old retro page shows live data (it updates) or a static snapshot. Unresolved. — [Atlassian Community: amnesia-proof retros](https://community.atlassian.com/t5/Confluence-articles/How-to-amnesia-proof-your-retrospectives/ba-p/1900930); [Atlassian Community: keeping Jira/Confluence in sync](https://community.atlassian.com/forums/Jira-Cloud-Admins-discussions/Discussion-How-do-you-keep-Jira-and-Confluence-in-sync-across/td-p/3088819)

### Inferences
- **Medium-high value for SprintFlow: a Decision log per project.** Each entry records the decision, date, owner, status and related tasks. It is cheap, and innovation teams lose decision context quickly.
- **Retro snapshots should freeze the metrics at sprint close.** The live-vs-static confusion shows that retro pages need fixed sprint metrics plus a live list of action items. SprintFlow can store a snapshot at sprint completion.
- **Low value:** a full wiki or space structure.

### Gaps
- I did not research Confluence 2025-2026 AI (Rovo) features or the "Loom/whiteboards in Confluence" features.

## Easy Agile: story maps, retros integrated with sprints, PI planning

### Takeaway
Easy Agile TeamRhythm (Jira app, v2.15.0 Nov 2025) combines several planning tools with the team's work:
- A user story map that turns the flat backlog into activity and step rows.
- Sprint and version swimlanes, Planning Poker and dependency lines.
- Retros tied to Jira, where action items become issues and incomplete actions resurface automatically.
- "Team Insights" that links delivery data to retros.

### Cited Findings
- TeamRhythm supports user story mapping, sprint planning, version planning, backlog refinement and team retrospectives. Sprints are planned on the story map with Planning Poker estimates, and dependency lines visualize issue links. — [Atlassian Marketplace: Easy Agile TeamRhythm](https://marketplace.atlassian.com/apps/1212078/easy-agile-teamrhythm-story-map-insights-retrospectives?tab=overview); [Easy Agile: TeamRhythm](https://easyagile.com/products/teamrhythm)
- Retro action items become Jira issues, and incomplete actions "resurface automatically". Retros work for Scrum and Kanban boards. "Team Insights connects directly to retrospectives for evidence-based improvement." — [Atlassian Marketplace: TeamRhythm](https://marketplace.atlassian.com/apps/1212078/easy-agile-teamrhythm-story-map-insights-retrospectives?tab=overview)
- Version 2.15.0 for Jira Cloud was released Nov 13, 2025. Server support has ended, and the apps are moving to Atlassian Forge in 2026. — [Atlassian Marketplace listing](https://marketplace.atlassian.com/apps/1212078/easy-agile-teamrhythm-story-map-insights-retrospectives)
- Easy Agile Programs covers program-level (PI) planning and retros/debriefs. TeamRhythm is positioned as the step up for cross-sprint action tracking and AI delivery insights. — [Easy Agile llms.txt / product info](https://easyagile.com/llms.txt)

### Inferences
- **Very high value for SprintFlow: retro action items as tasks that carry forward.** Unfinished actions should resurface in the next retro. This is the core loop missing from many retro tools and is cheap in Supabase: an action_item flag plus a link to the retro.
- **Medium value: a simple story map per project.** Columns are activities or steps and rows are sprints, using existing tasks. It helps innovation projects keep end-to-end flow visible, but it is more UI work.
- **Low-medium value: Planning Poker.** SprintFlow uses difficulty and estimated hours. Async estimation (each member submits, then reveal) could reduce bias, but it is optional for 5-10 people.
- **Low value: PI planning (Programs).** It is overkill for one small team.

### Gaps
- I did not fetch help.easyagile.com for exact retro formats, anonymity and voting options, or the 2025 AI "insights" mechanics. Only vendor and marketplace copy was available.
- Easy Agile Roadmaps was not researched (lower priority).

## Gamification and engagement mechanisms in these tools, and their reception

### Takeaway
Among the tools studied, only Todoist has explicit individual gamification (Karma points, daily and weekly goals, streaks). It ships with several opt-outs: vacation mode, days off, streak restore and disable. The team-oriented tools (Basecamp, Notion, Trello) mostly avoid points. Their engagement comes from passive visibility instead: Hill Chart movement, Card Aging fade, check-in digests and progress rings.

### Cited Findings
- Todoist Karma: points for adding and completing tasks on time and for streaks. Default goals are 5 per day and 25 per week. Includes vacation mode, days off, up to 3 support-restored streaks and a full disable option. — [Todoist: Introduction to Karma](https://todoist.com/help/articles/introduction-to-karma); [Todoist: vacation mode](https://todoist.com/help/articles/turn-on-or-off-vacation-mode-in-todoist-pAQmRp)
- Todoist checks goals on each task completion, so lowering a goal mid-day can still break a streak. This is an edge case that shows how strict streak logic can feel punitive. — [Todoist: Introduction to Karma](https://todoist.com/help/articles/introduction-to-karma)
- Basecamp frames a stalled Hill Chart dot as "effectively a raised hand". Visibility signals problems without anyone being called out, and conversation focuses on the work, not the person. — [Shape Up ch. 13](https://basecamp.com/shapeup/3.4-chapter-13)
- Trello Card Aging's planned removal in 2023 drew enough pushback that Atlassian reversed it. This is evidence that users value passive "neglect" signals. — [Atlassian Community: Card Aging](https://community.atlassian.com/t5/Trello-articles/A-new-way-to-filter-Trello-cards-saying-goodbye-to-the-Card/ba-p/2374997)

### Inferences
- **For SprintFlow, which already has trophies, hall of fame and per-sprint competition:**
  - Add Todoist-style safety valves: pause during vacation or absence, per-user opt-out from public ranking, and no penalty on days off.
  - Balance individual competition with team-level signals (sprint goal met, retro action items closed). Ranking people inside a 5-10 person team can backfire. Basecamp's "the work is the topic, not the person" stance supports framing metrics on work and scopes.
  - Reward behaviors that improve flow, not just volume: updating Hill positions, answering check-ins, closing retro actions. Points for task count incentivize splitting tasks. This is an inference with no source measuring it.

### Gaps
- I found no reliable, sourced studies or official data on user reception of Todoist Karma, such as retention impact or the share of users who disable it. Only anecdotal forum content exists, and it was not collected here.
- Level names and thresholds for Karma are unverified (sources conflict).
