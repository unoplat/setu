# Envision

**Open-source product management on top of ERPNext.** Plan work by product area and milestone, follow your own tasks across projects, and keep GitHub Issues in sync without leaving a keyboard-first board. Envision is built for first-class integration with [Unoplat Code Confluence](https://docs.unoplat.io), which will supply agent context and automatic documentation drawn from your code.

[![Docs](https://img.shields.io/badge/docs-envision--docs.unoplat.io-blue)](https://envision-docs.unoplat.io)
[![Release](https://img.shields.io/github/v/release/unoplat/setu?label=release)](CHANGELOG.md)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](license.txt)
![Frappe v16](https://img.shields.io/badge/Frappe-v16-0089ff)
![Status: beta](https://img.shields.io/badge/status-beta-blue)

Envision is a Frappe app that runs inside your ERPNext site. Browse the [documentation](https://envision-docs.unoplat.io) for setup instructions, user guides, and troubleshooting.

> [!NOTE]
> Envision is in beta. Releases are backwards-compatible with no planned breaking changes, though features are still actively refined.

**Contents:** [Available today](#available-today) · [Coming next](#coming-next) · [Keyboard shortcuts](#keyboard-shortcuts) · [Getting started](#getting-started) · [Documentation](#documentation) · [Release notes](#release-notes) · [License](#license)

## Available today

[Explore Envision in 20 screenshots](marketplace/README.md), from planning a milestone to reviewing a pull request on GitHub.

| Area | What you get |
| --- | --- |
| **Planning** | Module × status board, milestones with live progress, subtasks, priorities, tags, dates |
| **Personal work** | My tasks across projects, private todos and saved views, Inbox for assignments and mentions |
| **GitHub** | Two-way issue sync, linked pull requests, CI checks and inline code review |
| **Collaboration** | Project membership, Message Board, comments with mentions and quotes, live activity, project Links board |
| **Search** | Raycast-inspired, one-click search across all your data, along with actions (`Cmd/Ctrl+K`) |

## Coming next

| Area | What's planned |
| --- | --- |
| **Code Confluence** | First-class integration with [Unoplat Code Confluence](https://docs.unoplat.io) for agent context and automatic documentation |
| **Collaboration** | More granular project roles and permissions | (done)
| **Personal work** | Smart notifications |
| **Releases** | Release integration that connects tasks and milestones with what ships |
| **Knowledge** | Wiki for product docs, decisions, and team guides |

Order and dates are not committed. Have an idea or a need that isn't listed? [Open an issue](https://github.com/unoplat/setu/issues).

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl+K` | Search |
| `G` then `P` | Go to Projects |
| `G` then `T` | Go to My tasks |
| `G` then `I` | Go to Inbox |
| `G` then `S` | Go to Settings |
| `N` | New project |
| `D` | Toggle dark mode |
| `Cmd/Ctrl+Enter` | Create, save now, or post a comment, depending on where you are |
| `Cmd/Ctrl+Shift+Enter` | Expand or collapse the description editor |
| `Esc` | Leave the full description editor, keeping your edits |

Every shortcut can be changed in **Settings**. Record a single key, a chord, or a sequence. Envision warns you about conflicts, and you can reset one shortcut or all of them. See the full [keyboard shortcuts reference](https://envision-docs.unoplat.io/docs/keyboard-shortcuts).

## Getting started

### Requirements

- Frappe Framework v16 and ERPNext, on a working [bench](https://docs.frappe.io/framework/user/en/installation)
- Python 3.14 or later

### Install

```bash
bench get-app https://github.com/unoplat/setu
bench --site <your-site> install-app setu
```

Open **Envision** from the apps screen, or go to `/envision` on your site. Projects you create in Envision are enabled for it automatically. For detailed setup, roles, and project configuration, see the [installation guide](https://envision-docs.unoplat.io/docs/admin/installation) and [quickstart](https://envision-docs.unoplat.io/docs/getting-started/quickstart).

### Connect GitHub (optional)

1. In Envision, open **Settings → GitHub**, then create the GitHub App for your organization and install it.
2. Open a project's settings, choose a repository, and turn on Issue sync.

> [!NOTE]
> Publishing to GitHub shares task content with everyone who can access the selected repository.

See the [GitHub sync guide](https://envision-docs.unoplat.io/docs/github/overview) for full setup instructions and sync behavior.

Envision uses ERPNext's existing role permissions for Projects and Tasks. Anyone who can edit a task in ERPNext can edit it in Envision.

## Documentation

Full documentation is available at [envision-docs.unoplat.io](https://envision-docs.unoplat.io):

- [Quickstart](https://envision-docs.unoplat.io/docs/getting-started/quickstart) — open Envision, pick a project, and create your first task
- [Installation](https://envision-docs.unoplat.io/docs/admin/installation) & [Access and roles](https://envision-docs.unoplat.io/docs/admin/access-and-roles) — set up Envision on ERPNext and manage team access
- [Using Envision](https://envision-docs.unoplat.io/docs/guide/board) — boards, tasks, modules, milestones, saved views, and inbox
- [GitHub sync](https://envision-docs.unoplat.io/docs/github/overview) — connect a GitHub App and sync Issues both ways
- [Troubleshooting](https://envision-docs.unoplat.io/docs/help/troubleshooting) & [FAQ](https://envision-docs.unoplat.io/docs/help/faq) — common issues and answers

## Release notes

See [CHANGELOG.md](CHANGELOG.md) or the [release notes](https://envision-docs.unoplat.io/docs/release-notes) in the documentation for every release.

## License

[GNU Affero General Public License v3.0](license.txt).
