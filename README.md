# Sentry Issues for bb

Sentry issue browser and status controls for bb. It adds a **Sentry Issues**
sidebar panel and fetches issues from one or more configured connections.

## Showcase

These screenshots use synthetic Demo Workspace data and contain no customer
projects, issue identifiers, tokens, or Sentry URLs.

![Sentry Issues overview](assets/showcase/sentry-issues-overview.png)

![Sentry issue detail](assets/showcase/sentry-issues-detail.png)

![Sentry connection setup](assets/showcase/sentry-issues-setup.png)

The issue detail workspace keeps navigation and issue identity visible together.
Triage actions, permission-gated status changes, and Sentry navigation are
grouped into separate action areas so the toolbar remains usable at narrower
widths.

## Configure

This fork requires BB 0.48.1 or later. That version checks the selected
provider's Plan capability before it creates an investigation thread.

After installation, the Sentry Issues panel opens with an inline setup form.
Create separate named connections for personal and work accounts, or put
multiple project slugs under one organization:

- connection name and Sentry base URL
- an auth token with `project:read`, `event:read`, and `org:read`; add
  `event:write` or `event:admin` for status changes
- organization slug
- one or more project slugs, entered one per line or comma-separated
- environment, time range, issue query, and initial visible list size

The inbox defaults to showing unresolved issues. An empty Issue query fetches
all statuses so the status filter can switch between unresolved, resolved,
ignored, or all. Each connection stores its own filters, so personal and work
connections can use different environments, time ranges, or queries. Leave
Environment and Issue query empty to include everything.

The main inbox defaults to **All projects**, aggregating every configured
connection and project. Use the connection and project selectors to narrow the
view when needed. Aggregated rows retain their connection, organization, and
project identity, and issue routes include that identity so equal Sentry issue
IDs cannot collide across accounts or projects.

```sh
# From the directory that contains this checkout:
bb plugin install ./bb-sentry-issues

# Or, from inside this checkout:
bb plugin install .
```

Use **Edit connection** to add projects or change filters with the saved token. Changing the base URL (including a self-hosted path prefix)
or organization requires entering a token explicitly. Authenticated requests reject redirects.
The first startup after upgrade binds each legacy token to the destination saved at that time. **Discover projects** follows Sentry's
cursor pagination up to 500 projects and loads them into selectable checkboxes.
If Sentry omits a usable cursor, repeats a cursor, or reaches the safe page
bound, the form explicitly says the discovered list may be incomplete; manual
slugs remain available for self-hosted or older Sentry APIs where discovery is
unavailable.
**Test connection** validates the token's access to the organization and each
configured project without returning or logging the token.

The inbox keeps connection scope, health, filters, and refresh actions together;
search can be focused with `/`, and active filters can be cleared in one click.
The connection editor also masks tokens by default and makes automatic or
manual local-project links visible beside each Sentry project.

Connection metadata is kept in the plugin store, while tokens remain in BB's
protected secret storage; the managed secret backing field in plugin settings
should not be edited directly. The settings and Issues views show whether a
connection is not checked, healthy, partially failing, or unavailable,
including its last successful sync, last failure, and failed project targets.
A token being present only means the connection is configured, not that it is
live. **Remove connection** requires explicit confirmation and deletes the
protected token, metadata, health record, cached issues, cached details, and
local project links.

Issue snapshots are persisted in SQLite per connection, project, and filter
set. Refreshes fetch bounded pages and **Load more** follows Sentry's cursor
until the per-target cache ceiling of 500 issues; duplicate issue IDs are
upserted instead of growing the cache. Issue detail rows are capped at 100 per
connection/project/filter target. A full page without a usable cursor, failed
target, or partial refresh stays marked incomplete and surfaces the existing
attention state. The Issues page heading displays unresolved cached issues in
three separate icon badges: Error (fatal and error), Warning (warning), and
Info (info, debug, or unknown) across all configured targets, independent of
the selected view. The sidebar accessory only shows **New** when a sync finds
an unresolved issue ID that was not in the previous snapshot; it clears on the
next successful sync after that issue is already part of the saved snapshot.
Each issue card also shows its triage state: not started, running, complete,
failed, or a recorded triage run, with the run count and latest thread state
available on the badge.
The queue also includes counters for **Ready to triage**, **Triage running**,
**Triaged**, and **Failed**, scoped to the currently loaded issue view.
The individual issue page refreshes linked BB thread state, presents active
thread states as **Running**, and polls while a linked thread remains active.

Issue detail fetches up to 10 recent events and attempts the Sentry project event
detail endpoint for the latest event. Exception values and frames, breadcrumbs,
request, contexts, user, SDK, and extra data are normalized recursively,
redacted for PII and sensitive keys, and bounded before storage or display.
Large stack, breadcrumb, and data sections stay collapsed or scroll within a
fixed height. If an event list or detail endpoint is unavailable, the issue
page keeps the latest summary and explains the fallback; selecting another
recent event makes the same bounded detail request when supported.

Triage can detect a local BB project when its checkout's `origin` repository
matches the Sentry project slug exactly and uniquely. Detection is performed by
this plugin from BB's project list; it does not depend on the GitHub Extended
plugin. Ambiguous or unmatched repositories can be linked manually in the
connection form, and a manual link always takes precedence. **Start triage** and **New triage run** open BB’s native new-thread composer in the linked project. Choose a provider, model, and workspace (including a new worktree and its base branch, when available), then submit. **Open triage** reopens the existing linked thread. Cancelling leaves previous investigations intact. New investigations request the provider's structured Plan action and BB's
`accept-edits` permission mode. BB supports `accept-edits`, `auto` and `full`.
The first uses a writable workspace with user-reviewed escalation. Plan mode
asks the provider to investigate and propose a plan for approval before execution.
The thread has no read-only filesystem guarantee. BB rejects providers without a
Plan action. The plugin never retries as an ordinary turn and withholds its Sentry
status tool from its own investigation threads. Reopening an existing thread keeps
that thread's original permissions and history. Related thread links are stored in SQLite,
shown on the issue page, and removed with the connection's cached artifacts.

The BB composer also provides a native @ mention provider for cached Sentry
issues. Search is cache-backed to stay within the composer time budget; resolving
a picked issue refreshes its normalized context when possible and
shares the same allowlist as triage: validated route identifiers, severity,
occurrence count, recognized exception classes and numeric stack positions with
in-app flags. Free-text issue titles and messages, paths, source lines, tags,
breadcrumbs, URLs, request data, user data and extra fields stay out of these
model inputs. The provider can also inspect code in the linked project during triage.

Assistant messages can render a live issue card when the exact Sentry identity
is available. Emit the directive on its own line using the connection id,
project slug, and Sentry issue id:

```md
::sentry-issue{connection="work" project="web" issue="123456" title="Optional fallback title"}
```

The card shows current severity, status, event count, triage state, connection,
and project. Selecting it opens the issue in a thread panel; the external link
opens the normal Sentry Issues view. If the exact identity is unavailable, use
ordinary text rather than guessing.

When **Start triage** creates a thread, the card is rendered at the start of the
first assistant response. BB does not evaluate plugin message directives inside
user prompts, so the initial prompt carries bounded issue context rather than
raw directive markup.

The plugin makes bounded read requests and issue-status updates to Sentry and
stores normalized issue snapshots for offline/read-through fallback. HTTPS is
required for remote Sentry URLs; plain HTTP is accepted only for localhost,
127.0.0.1, or ::1 development endpoints. Response bodies are capped at
512 KiB, normalized strings at 1,000 characters, nested values at bounded depth
and entry counts,
issue caches at 500 items per target, detail caches at 100 rows per target, and
RPC outputs at their contract limits. Email addresses, IPv4/IPv6 addresses,
sensitive fields, sensitive tag keys/values, URL credentials/query secrets,
bearer-like values, and URL fragments are redacted before issue data reaches
the UI or agent context. Tokens are never returned or logged.

Issue detail pages can **Resolve**, **Resolve in next release**, or **Reopen**
issues with a confirmation step. Agents have the `sentry_update_issue_status`
tool and must pass the exact issue identity plus `confirm: true`; status writes
reconcile the local cache and publish an issue refresh signal. Status changes
need Sentry's `event:write` (or `event:admin`) scope. The plugin checks each
project's effective Sentry access before showing status controls or selecting
the agent tool; if that permission cannot be verified, status changes stay
hidden and blocked. Read-only tokens continue to work for browsing and triage.

Project discovery uses Sentry's
[organization projects API](https://docs.sentry.io/api/organizations/list-an-organizations-projects/);
tokens without the required organization scope, self-hosted deployments, and
older API variants can return an unsupported/forbidden response, which is why
manual project entry remains the fallback.

The project issues endpoint used for 24-hour and 14-day focused queries is
deprecated by Sentry and remains for compatibility with deployments that
support it; longer time ranges use the organization issues endpoint. Sentry
deployments that omit a usable pagination Link cursor are reported as
incomplete rather than being presented as complete.

## Development

```sh
npm install --include=dev
npm run check
npm test
npm run build

# After rebuilding a local checkout, reload the live plugin:
bb plugin reload sentry-issues
```
