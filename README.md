# after-effects-mcp

Let AI assistants (Claude, Cursor, Antigravity, or any MCP client) drive **Adobe After Effects**: build compositions, layers, keyframes, expressions and effects, look at the result, and render it.

<p>
  <a href="https://github.com/Dszae/after-effects-mcp/actions/workflows/ci.yml"><img src="https://github.com/Dszae/after-effects-mcp/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="MIT license" />
</p>

<p align="center">
  <img src="assets/demo.gif" alt="Title animation rendered by aerender from a composition an AI agent built through this server" width="720" />
  <br />
  <sub>Real output: an agent built this comp in After Effects 2024 through this server (20 build calls over MCP), then rendered it with <code>ae_render_composition</code>.</sub>
</p>

## One prompt in the AE Agent panel

> *"create a movie title like Text Logo for my name Dipesh Sapkota"*

This prompt was typed into the [AE Agent panel](#use-it-inside-after-effects-ae-agent-panel) inside After Effects 2024, running on Claude through a Claude Code sign-in with no API key. It was done in 147 s. The agent built a new 10-second comp with 11 layers:
- fractal-noise smoke;
- gold title text with bevel, light sweep and glow;
- glowing lines and a lens flare;
- letterbox bars and a fade-out.

The frames below are rendered straight from that comp.

<p align="center">
  <img src="assets/screenshots/agent-title.jpg" alt="Gold cinematic title reading DIPESH SAPKOTA, COMING SOON, over dark smoke, built by the AE Agent panel" width="720" />
</p>

<p align="center">
  <img src="assets/screenshots/agent-title-frames.jpg" alt="Four frames of the title animation: letters fading in at 1.5 s and 2.5 s, a lens flare sweep at 4 s, and the fade-out at 9.6 s" width="720" />
</p>

| The panel after the run | The timeline it built |
|---|---|
| <img src="assets/screenshots/ae-agent-panel.png" alt="AE Agent panel showing the prompt, its steps (including one failed script it recovered from) and the agent's summary, done in 147 s" /> | <img src="assets/screenshots/agent-title-timeline.png" alt="After Effects timeline of the title comp: fade out, letterbox, vignette, lens flare, tagline, lines and title layers" /> |

## Screenshots (from an MCP client)

These were captured from After Effects 2024 right after an AI client built a comp over MCP, and cropped to the relevant panels.

| The timeline the agent built | The composition viewer |
|---|---|
| <img src="assets/screenshots/ae-timeline.png" alt="After Effects timeline with layers, adjustment layers and keyframes created over MCP" /> | <img src="assets/screenshots/ae-comp-viewer.png" alt="After Effects composition viewer showing the AI-built title card" width="320" /> |

**What the AI sees.** `ae_export_frame` returns the rendered frame as an image, so a multimodal model can check its own work:

<img src="assets/screenshots/export-frame.png" alt="Frame exported from After Effects and returned to the AI as an image" width="640" />

## What you can do

- **Projects:** open, save, close, create, inspect.
- **Compositions:** list, inspect every layer and transform, create, duplicate.
- **Layers:** text, solid, shape (rectangle/ellipse), null, camera, light, adjustment, imported footage; move, scale, rotate, fade, parent, retime, delete.
- **Animation:** keyframes at any time, expressions (`wiggle`, `loopOut`, ...), any property by path.
- **Effects:** add any effect by match name or display name, set its parameters, remove it.
- **Output:** export a frame as an image for the AI to look at, add to the Render Queue, or render in the background with `aerender` and live frame progress.
- **Escape hatch:** run any ExtendScript with `ae_eval_script`.
- **Or skip the AI client:** type prompts straight into the **AE Agent** panel inside After Effects, using your Claude, ChatGPT or Antigravity sign-in ([below](#use-it-inside-after-effects-ae-agent-panel)).

## Built to be safe in an editor's project

- **Every tool call is one undo step.** Press `Ctrl+Z` / `Cmd+Z` in After Effects to undo anything the AI did.
- **Your unsaved work is never discarded silently.** `ae_new_project` and `ae_open_project` refuse while the open project has unsaved changes, and tell the AI to ask you to save or discard.
- **No frozen After Effects.** Scripts run with AE's warning dialogs suppressed, and tools refuse actions that would open a modal prompt (like Save As).
- **Clean timeouts.** If AE is busy and a command times out, it is cancelled, so it won't run unexpectedly later.
- **One command at a time,** in the order the AI sent them.
- **Honest render results.** `aerender` exits with code 0 even when a render fails, so the server reads its log and reports the real error.

## Requirements

- **Adobe After Effects.** Tested end to end on After Effects 2024 for Windows. macOS uses AppleScript (`DoScriptFile`); it is implemented but not yet verified on a Mac.
- **Node.js 18 or newer.**
- **One After Effects setting (required):** open *Edit > Preferences > Scripting & Expressions* (macOS: *After Effects > Settings > Scripting & Expressions*) and turn on **Allow Scripts to Write Files and Access Network**. The server reads each command's result from a file AE writes, so nothing works without it.

## Install

```bash
git clone https://github.com/Dszae/after-effects-mcp.git
cd after-effects-mcp
npm install
npm run build
```

Optional: `npm link` puts `after-effects-mcp` and `ae-agent` on your PATH.

## Connect your AI client

The server speaks MCP over stdio. Point your client at `dist/index.js`. On Windows, forward slashes in paths avoid JSON escaping mistakes (`C:/Users/you/after-effects-mcp/dist/index.js`).

**Claude Desktop:** edit `claude_desktop_config.json` (Windows: `%APPDATA%\Claude\`, macOS: `~/Library/Application Support/Claude/`):

```json
{
  "mcpServers": {
    "after-effects": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/after-effects-mcp/dist/index.js"]
    }
  }
}
```

**Claude Code:**

```bash
claude mcp add after-effects -- node /ABSOLUTE/PATH/TO/after-effects-mcp/dist/index.js
```

**Cursor:** *Settings > MCP > Add new MCP server*, or `.cursor/mcp.json` with the same JSON as Claude Desktop.

**Antigravity / others:** see the ready-made files in [`config/`](config/).

Then ask something like *"Create a 1080x1920 30fps comp called Reel, add a dark background and a centred white title that fades in over the first second, then show me frame 2."*

## Configuration

All optional. Set them in your MCP client's `env` block (a `.env` file only works if it is in the folder the server is started from).

| Variable | Default | What it does |
|---|---|---|
| `AE_MCP_BRIDGE_MODE` | `auto` | `auto`/`cli` drive the real After Effects. `mock` simulates AE in memory for testing without AE; it never touches a real project. |
| `AE_APP_PATH` | auto-detected | Full path to `AfterFX.exe` (Windows) or the `Adobe After Effects 20XX.app` bundle (macOS), if AE is installed somewhere unusual or you want to pin one version. |
| `AE_AERENDER_PATH` | auto-detected | Full path to `aerender` for `ae_render_composition`. |

With several After Effects versions installed, commands go to the version that is already open. If none is open, the newest is launched (pin one with `AE_APP_PATH`).

## Tools (33)

### System
| Tool | What it does |
|---|---|
| `ae_get_system_status` | Installed versions, whether AE is running, and setup problems (e.g. the scripting preference is off) |
| `ae_launch_app` | Start After Effects (optionally a specific year) |
| `ae_eval_script` | Run custom ExtendScript; its `return` value comes back as JSON |

### Project
| Tool | What it does |
|---|---|
| `ae_get_project_info` | Path, unsaved changes, bit depth, item counts |
| `ae_new_project` | New project (refuses if there are unsaved changes) |
| `ae_open_project` | Open an `.aep` (refuses if there are unsaved changes) |
| `ae_save_project` | Save, or Save As with `filePath` |
| `ae_close_project` | Close, saving by default (`saveChanges: false` discards) |

### Compositions
| Tool | What it does |
|---|---|
| `ae_list_compositions` | All comps with size, fps, duration |
| `ae_get_composition` | A comp with every layer, transform and text setting |
| `ae_create_composition` | New comp: name, size, duration, fps, background colour |
| `ae_duplicate_composition` | Duplicate a comp, optionally renamed |

### Layers
| Tool | What it does |
|---|---|
| `ae_list_layers` | Layers of a comp |
| `ae_create_text_layer` | Text with font, size, fill, stroke, tracking, alignment, position |
| `ae_create_solid_layer` | Solid colour layer |
| `ae_create_shape_layer` | Rectangle or ellipse with fill and stroke |
| `ae_create_null_layer` | Null for rigs and parenting |
| `ae_create_camera_layer` | 3D camera |
| `ae_create_light_layer` | 3D light |
| `ae_create_adjustment_layer` | Adjustment layer for grades and effects |
| `ae_import_footage` | Import video, audio or images, optionally into a comp |
| `ae_modify_layer` | Position, scale, rotation, opacity, anchor, 3D, parent, in/out points, name, visibility, lock |
| `ae_delete_layer` | Remove a layer |

### Animation
| Tool | What it does |
|---|---|
| `ae_set_property_value` | Set any property by path (e.g. `["Transform","Opacity"]`); on an animated property it sets a keyframe at the current time |
| `ae_add_keyframe` | Keyframe any property at a time in seconds |
| `ae_set_expression` | Set or disable an expression; returns AE's expression error if there is one |

### Effects
| Tool | What it does |
|---|---|
| `ae_add_effect` | Add by match name (`ADBE Gaussian Blur 2`) or display name (`Glow`) |
| `ae_set_effect_parameter` | Set a parameter, e.g. `Blurriness` |
| `ae_remove_effect` | Remove an effect |

### Output
| Tool | What it does |
|---|---|
| `ae_export_frame` | Save one frame as PNG and return it to the AI as an image |
| `ae_render_queue_add` | Add a comp to the Render Queue with optional templates |
| `ae_render_composition` | Background render with `aerender`, with live frame progress. Renders the open project's saved file unless `projectPath` is given; warns if there are unsaved changes. The output module template decides the format, and the result has the real output path. |

### Batch
| Tool | What it does |
|---|---|
| `ae_batch_commands` | Run several tools in order in one call, stopping at the first failure. Each step is its own undo step. |

## Use it inside After Effects (AE Agent panel)

A dockable panel where you type what you want and the agent does it in the open project. It runs on **Claude, ChatGPT (Codex) or Antigravity with the subscription you're already signed in to**, so you don't need an API key. If you'd rather use a key, it also takes an Anthropic, OpenAI or Google Gemini API key.

<img src="assets/screenshots/ae-agent-settings.png" alt="AE Agent Settings tab with Claude (your Claude Code sign-in) selected and no API key needed" width="360" />

See [one prompt in the AE Agent panel](#one-prompt-in-the-ae-agent-panel) for what a run looks like.

1. Install as above (`npm install`, `npm run build`).
2. Install and sign in to at least one of these apps, from a terminal:

   | Pick in the panel | Install | Sign in once |
   |---|---|---|
   | Claude (your Claude Code sign-in) | [Claude Code](https://claude.com/claude-code) | `claude`, then log in with your Claude account |
   | ChatGPT (your Codex sign-in) | `npm install -g @openai/codex` | `codex`, then sign in with ChatGPT |
   | Antigravity (your Google sign-in) | [Antigravity](https://antigravity.google) (includes the `agy` command) | `agy`, then sign in with Google |

3. Run `npm run install-panel` from that same terminal. It copies the panel into each After Effects version's user `ScriptUI Panels` folder (no admin rights needed) and lists which of the apps it found.
4. Restart After Effects and open **Window > AE Agent.jsx**. Dock it wherever you like.
5. In its **Settings** tab, under **AI to use**, pick your app (or an API key provider and paste the key).
6. In the **Agent** tab, type a request and press **Run** (or Ctrl+Enter / Cmd+Enter).

- **Tell it my active comp and selected layers** (on by default) lets you say things like *"make the selected layers bounce in one after another"*.
- **Steps** lists each action as it happens; **Result** shows the agent's summary or the error.
- **Stop** halts it before its next action. Every action is its own undo step.
- After Effects stays usable while the agent works: it runs in a background Node.js process.
- **Sign-in apps:** the panel starts the official `claude`, `codex` or `agy` app in the background. Your login stays in that app (the panel never sees it), and runs count toward that subscription's usage limits.
- The panel limits these apps to the After Effects tools. Claude Code runs with its own tools off. Codex runs with its shell off in a read-only sandbox. The panel refuses anything else Antigravity asks to do.
- **Model** is optional: for example `sonnet` or `opus` for Claude, or a model name your Codex account offers. For Antigravity, a wrong name gets an error that lists the models you can use.
- **API keys:** each provider's key is stored in After Effects' preferences on your computer and is sent only to that provider. Requests are billed to your key.
- Run `npm run install-panel` again if you move this folder, reinstall Node.js, or install one of the apps later.

## Standalone agent CLI (`ae-agent`)

Run prompts from a terminal with your own API key, without an MCP client:

```bash
export ANTHROPIC_API_KEY=...        # or OPENAI_API_KEY / GEMINI_API_KEY
ae-agent "Create a 1920x1080 comp called Intro with a centred white title 'Hello'"
ae-agent "Add a slow wiggle to every shape layer" --provider anthropic --model claude-sonnet-5-5
ae-agent --help
```

Defaults: `claude-sonnet-5-5`, `gpt-4o`, `gemini-2.5-pro`. Pass `--model` to use another.

## Troubleshooting

| Symptom | Fix |
|---|---|
| *"After Effects did not respond within 30s"* | Turn on **Allow Scripts to Write Files and Access Network** (see Requirements). Make sure no dialog is open in AE and it isn't rendering. `ae_get_system_status` reports the preference if it can read it. |
| *"After Effects not found"* | Set `AE_APP_PATH` to `AfterFX.exe` / the `.app`. |
| The first command is slow | If AE wasn't open, the first command launches it and waits up to 3 minutes for it to start. |
| A different AE version opened | Open the version you want first, or set `AE_APP_PATH`. |
| macOS asks to let your app control "Adobe After Effects" | Allow it. The server sends scripts through AppleScript. |
| A render's file has a different extension | The output module template decides the format (the default is often H.264 `.mp4`). Pass `outputModuleTemplate`; the result shows the real path. |
| A long render is cut off by your AI client | Some clients cap how long one tool call may run. Raise the client's MCP tool timeout, render a shorter frame range, or use `ae_render_queue_add` and render from After Effects. |
| *"The open project has unsaved changes"* | Working as intended. Save (`ae_save_project`) or discard (`ae_close_project` with `saveChanges: false`) first. |
| AE Agent is not in the Window menu | Restart After Effects after `npm run install-panel`. If the installer found no settings folder, open and quit After Effects once, then run it again. |
| AE Agent: *"Could not start the agent"* or *"The agent did not start"* | Run `npm run install-panel` again (Node.js or this folder moved), then restart After Effects. |
| `install-panel` says the path has non-English characters | After Effects can't start programs from such paths on Windows unless Windows has a short name for them. Move this folder to a plain path such as `C:\after-effects-mcp`. |
| AE Agent: *"Claude Code / Codex / Antigravity was not found on this computer"* | Install that app (see the table above), sign in to it once in a terminal, then run `npm run install-panel` again from that terminal and restart After Effects. |
| AE Agent: *"... is not signed in on this computer"* | Open a terminal, run `claude`, `codex` or `agy`, and sign in. Then press **Run** again. |

## How it works

```
AI client ──MCP (stdio)──▶ after-effects-mcp ──▶ After Effects
                             │  validates args      Windows: AfterFX.exe -r script.jsx
                             │  generates JSX       macOS:   osascript DoScriptFile
                             │  queues commands     AE writes the JSON result to a temp file
                             └──▶ aerender (background renders, progress parsed from its log)
```

Each command is wrapped in an undo group, a JSON polyfill (ExtendScript is ES3), dialog suppression, error capture, and a cancel check used after timeouts.

## Development

```bash
npm test          # vitest with coverage (thresholds enforced)
npm run build     # type-check and compile to dist/
AE_MCP_BRIDGE_MODE=mock npm run dev   # run without After Effects
```

The unit tests use a simulated AE and run on any OS. Before a release, also run the real check with After Effects open:

```bash
npm run build && npm run test:ae
```

It connects over MCP exactly like an AI client, builds the demo comp above in a new project (it refuses if you have unsaved changes), exports a frame, and renders 90 frames with progress. That is how the screenshots above were made.

## License

MIT
