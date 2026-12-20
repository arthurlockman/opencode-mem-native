# opencode-mem-explorer

An OpenCode Desktop GUI plugin that brings the [opencode-mem](https://opencode-mem.zhafron.my.id/) web UI into a native side panel.

The plugin targets the experimental GUI plugin contract `1.22` and talks to the local opencode-mem web server (default `http://127.0.0.1:4747`) over HTTP. It requests only the `network` capability. The API token is read automatically from the web UI's index page (`window.__OPENCODE_MEM_TOKEN__`), so no token needs to be stored in OpenCode config.

## Features

- **Project Memories**: browse and search memories and linked user prompts, filter/rename tags, select and bulk delete, add/edit/delete memories, pin/unpin, pagination.
- **Maintenance**: Cleanup, Deduplicate, Dreaming (including partial-failure reporting), and Memory Trash with Restore.
- **Embedding migration**: detects dimension/config mismatches and offers Fresh Start or Re-embed, with model-provider setup when needed.
- **User Profile**: view/refresh preferences, patterns, and workflows; edit/delete items; version history; AI Cleanup with item selection and a reviewable merge/remove diff before applying.
- **Skills**: search, preview, create, edit, and delete shared skills (with OpenCode-compatible kebab-case IDs).
- **Markdown vault**: shows only when the markdown backend is enabled; vault path, watcher/sync status, Reindex, searchable file list, and opening vault files in the memory editor.
- **Stats**: overview tiles, profile summary, 14-day activity table, and storage shard health cards.
- **Model**: choose and save the provider/model used for background tasks, with a searchable model picker.

## Install

OpenCode Desktop discovers GUI plugins placed in `~/.config/opencode/plugins/<id>/` (a folder or symlink whose root contains `plugin.toml`). For this checkout:

```sh
ln -sfn /Users/arthur/Developer/opencode-mem-native/gui \
  ~/.config/opencode/plugins/opencode-mem-explorer
```

Alternatively, point an entry in `~/.config/opencode/opencode.json(c)` at the package directory (`"package": "/Users/arthur/Developer/opencode-mem-native"`).

OpenCode Desktop lists a new plugin as **Waiting for your OK** under **Settings > Extensions > Plugins** and asks you to enable it on first run, listing the requested capability (`network`). After enabling it:

- Open **Memory Explorer** from the session side panel launcher, the command palette (`Memory Explorer: Toggle panel`, `mod+alt+m`), or `/memory`.

## Options

Both options are optional:

| Option | Default | Description |
| --- | --- | --- |
| `baseUrl` | `http://127.0.0.1:4747` | Base URL of the opencode-mem web server. |
| `host` / `port` | `127.0.0.1` / `4747` | Used to build `baseUrl` when `baseUrl` is omitted. |
| `token` | auto | Explicit API token; when omitted, the plugin reads it from the web UI index page. |

## Development and tests

```sh
npm test
```

The test suite covers the API client (token handling, retry on 401, error envelopes), utility helpers, and a headless UI harness that drives the panel and every dialog against an in-memory mock of the opencode-mem API.

For a quick load check against a local Desktop build:

```sh
/Applications/OpenCode.app/Contents/MacOS/OpenCode \
  --plugin-dir /Users/arthur/Developer/opencode-mem-native/gui \
  --plugin-index
```

## Layout

```text
gui/
  plugin.toml     manifest
  init.js         window setup, state, actions, contributions
  api.js          HTTP client for /api/v2/*
  views.js        panel and tab renderers
  dialogs.js      modal dialog renderers
  util.js         formatting and pure helpers
  icons/brain.svg panel/titlebar icon
test/
  harness.js      mock @opencode/plugin + @opencode/ui host
  run-tests.js    unit + UI flow tests
```
