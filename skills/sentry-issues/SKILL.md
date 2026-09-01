---
name: sentry-issues
description: Use when working with a Sentry issue from the Sentry Issues plugin or when reporting a Sentry issue in a BB thread.
---

# Sentry issue cards

When referring to a Sentry issue in an assistant response, render its live
issue card on its own line when the exact connection id, project slug, and
Sentry issue id are available:

```md
::sentry-issue{connection="work" project="web" issue="123456" title="Optional fallback title"}
```

Use the exact `connection.id`, `connection.projectSlug`, and `issue.id` from
the Sentry issue context. The short issue id is useful as a label, but it is
not a substitute for `issue.id`. The optional `title` is only a loading and
not-found fallback.

Emit one directive per line and do not put it inside inline code or a fenced
code block. If the exact target identity is unavailable, use ordinary text
instead of guessing. The card shows the current severity, status, event count,
triage state, connection, and project; clicking it opens the issue in the
thread panel.
