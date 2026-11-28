# after-effects-mcp

<p align="center">
  <img src="assets/hero-banner.png" alt="After Effects MCP Banner" width="100%" />
</p>

> **Enterprise-Grade Model Context Protocol (MCP) Server for Adobe After Effects Automation**  
> Control After Effects directly from AI agents (**Claude Code**, **Antigravity**, **Cursor**, **Windsurf**, **Claude Desktop**) or directly using LLM API keys (**OpenAI**, **Anthropic**, **Gemini**).

<p align="center">
  <a href="https://github.com/Dszae/after-effects-mcp/actions"><img src="https://github.com/Dszae/after-effects-mcp/actions/workflows/ci.yml/badge.svg" alt="CI Build" /></a>
  <a href="https://github.com/Dszae/after-effects-mcp"><img src="https://img.shields.io/badge/tests-89%2F89%20passed-success.svg" alt="Tests" /></a>
  <a href="https://github.com/Dszae/after-effects-mcp"><img src="https://img.shields.io/badge/coverage-94.5%25%20lines-success.svg" alt="Coverage" /></a>
  <a href="https://github.com/Dszae/after-effects-mcp"><img src="https://img.shields.io/badge/TypeScript-5.7-blue.svg" alt="TypeScript" /></a>
  <a href="https://github.com/Dszae/after-effects-mcp"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License" /></a>
</p>

---

## 🎬 Live Agent Execution Demo

<p align="center">
  <img src="assets/demo.gif" alt="After Effects AI MCP Server Demo" width="100%" />
</p>

---

## 🖥️ Visual Showcase & UI Layout

<p align="center">
  <img src="assets/screenshot-showcase.png" alt="After Effects MCP Showcase" width="100%" />
</p>

---

## 🚀 Key Capabilities

- **33 High-Level & Granular MCP Tools**: Complete control over projects, compositions, typography layers, solids, vector shapes, 3D cameras, lights, adjustment layers, footage import, transforms, keyframes, expressions, and effects.
- **Multimodal Visual Feedback**: `ae_export_frame` instantly renders timeline snapshots at any timestamp to PNG and passes base64 previews back to multimodal LLMs (Claude 3.5 Sonnet, GPT-4o, Gemini 1.5 Pro) to inspect motion design visually.
- **Autonomous Atomic Undo Groups**: Every operation is wrapped in native `app.beginUndoGroup` / `app.endUndoGroup` so any AI action can be instantly undone inside After Effects with `Ctrl+Z` (`Cmd+Z`).
- **Defensive ES3 ExtendScript Polyfills**: Embeds a zero-dependency JSON2 serializer/parser and error handling harness directly in the preamble of all scripts to avoid ES3 engine crashes.
- **Multi-Transport Execution Bridges**:
  - `cli` mode: Direct headless or interactive execution via `AfterFX.exe -r` with atomic temp JSON file IPC.
  - `socket` mode: Low-latency TCP server on `localhost:12492` communicating with persistent ExtendScript listener for sub-10ms response times.
  - `aerender` mode: Dedicated multi-threaded background video rendering via `aerender.exe` with real-time frame progress streaming.
  - `mock` mode: Stateful virtual After Effects engine in pure TypeScript for offline testing, CI/CD, and simulation with 100% test fidelity.
- **Direct LLM Agent Runner CLI (`ae-agent`)**: Run natural language prompts directly from your terminal using your choice of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`.

---

## 📦 Installation & Setup

```bash
# 1. Clone the repository
git clone https://github.com/Dszae/after-effects-mcp.git
cd after-effects-mcp

# 2. Install dependencies and compile
npm install
npm run build

# 3. (Recommended) Link globally so `after-effects-mcp` and `ae-agent` commands work everywhere
npm link

# 4. Run automated test suite (89 tests, 100% verified)
npm test
```

---

## 🔌 Connecting to AI Agents

### 1. Claude Desktop
Add the server to your `claude_desktop_config.json`:
- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "after-effects": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/after-effects-mcp/dist/index.js"],
      "env": {
        "AE_MCP_BRIDGE_MODE": "auto"
      }
    }
  }
}
```
*(If you ran `npm link`, you can simply set `"command": "after-effects-mcp"` and omit `args`).*

### 2. Cursor
In **Cursor Settings** → **Features** → **MCP** → **Add New MCP Server**:
- **Name**: `after-effects`
- **Type**: `command`
- **Command**: `after-effects-mcp` *(or `node /ABSOLUTE/PATH/TO/after-effects-mcp/dist/index.js`)*

Or create `.cursor/mcp.json` in your project root:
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

### 3. Claude Code & Antigravity
Run directly in your terminal:
```bash
# If globally linked with `npm link`:
claude mcp add after-effects after-effects-mcp

# Or using absolute path:
claude mcp add after-effects node /ABSOLUTE/PATH/TO/after-effects-mcp/dist/index.js
```

---

## 🤖 Using with LLM API Keys (`ae-agent` CLI)

If you don't use Claude Desktop or Cursor, you can run prompts directly from any terminal using OpenAI, Anthropic, or Gemini:

```bash
# Set your API key in environment or .env file
export OPENAI_API_KEY="sk-..."
# or export ANTHROPIC_API_KEY="sk-ant-..."
# or export GEMINI_API_KEY="AIza..."

# Execute motion design prompts directly
ae-agent "Create a 1080x1920 60fps comp called ShortsReel, add a dark background solid, and add a centered glowing white title 'Future of Motion'"

# Specify provider or model
ae-agent "Add a 3D orbit camera and a bounce entrance animation" --provider anthropic --model claude-3-5-sonnet-latest
```

---

## 🛠️ Complete Tools Reference (33 Tools)

### System & Lifecycle
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_get_system_status` | Inspect installed AE versions, running process, active bridge, platform | *(none)* |
| `ae_launch_app` | Launch Adobe After Effects application if closed | `versionYear?` (e.g. 2024, 2025) |
| `ae_eval_script` | Execute arbitrary custom ExtendScript (JSX) safely with JSON return | `script`, `undoName?` |

### Project Management
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_get_project_info` | Inspect active project stats (path, item counts, color depth, timecode) | *(none)* |
| `ae_new_project` | Create a fresh blank project | *(none)* |
| `ae_open_project` | Open an `.aep` project file | `filePath` |
| `ae_save_project` | Save current project in-place or Save As to target path | `filePath?` |
| `ae_close_project` | Close current project | `saveChanges?` (default: true) |

### Composition Management
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_list_compositions` | List all comps with ID, name, dimensions, framerate, duration | *(none)* |
| `ae_get_composition` | Deep inspect comp hierarchy, all layers, transforms, and properties | `compIdentifier` (name or ID) |
| `ae_create_composition` | Create a new composition | `name`, `width`, `height`, `duration`, `frameRate`, `pixelAspect?`, `bgColor?` |
| `ae_duplicate_composition` | Duplicate an existing composition | `compIdentifier`, `newName?` |

### Layer Creation & Control
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_list_layers` | List all layers in a composition | `compIdentifier` |
| `ae_create_text_layer` | Create typography layer with styling and positioning | `compIdentifier`, `text`, `fontSize?`, `fontFamily?`, `fillColor?`, `strokeColor?`, `strokeWidth?`, `position?`, `justification?`, `tracking?` |
| `ae_create_solid_layer` | Create solid color layer | `compIdentifier`, `name`, `color` ([r,g,b] 0-1), `width?`, `height?`, `duration?` |
| `ae_create_shape_layer` | Create vector shape layer (rect/ellipse with stroke and fill) | `compIdentifier`, `shapeType` ('rectangle'\|'ellipse'), `size`, `fillColor?`, `strokeColor?`, `strokeWidth?`, `position?` |
| `ae_create_null_layer` | Create null controller layer for rigs and parenting | `compIdentifier`, `name?`, `duration?` |
| `ae_create_camera_layer`| Create 3D camera layer | `compIdentifier`, `name?`, `centerPoint?` |
| `ae_create_light_layer` | Create 3D light source | `compIdentifier`, `name?`, `centerPoint?` |
| `ae_create_adjustment_layer` | Create adjustment layer for color grade and composite effects | `compIdentifier`, `name?` |
| `ae_import_footage` | Import video/audio/image asset and optionally insert into comp | `filePath`, `compIdentifier?` |
| `ae_modify_layer` | Modify transforms (pos, scale, rot, opacity, anchor), 3D switch, timing, parenting | `compIdentifier`, `layerIdentifier`, `transform?`, `name?`, `enabled?`, `locked?`, `is3D?`, `parentIndex?`, `inPoint?`, `outPoint?`, `startTime?` |
| `ae_delete_layer` | Remove a layer from a composition | `compIdentifier`, `layerIdentifier` |

### Animation, Keyframes & Expressions
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_set_property_value` | Set static value on any property path | `compIdentifier`, `layerIdentifier`, `propertyPath`, `value` |
| `ae_add_keyframe` | Add animation keyframe at a timestamp | `compIdentifier`, `layerIdentifier`, `propertyPath`, `time`, `value` |
| `ae_set_expression` | Set or update an After Effects mathematical expression | `compIdentifier`, `layerIdentifier`, `propertyPath`, `expression`, `enabled?` |

### Effects & Presets
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_add_effect` | Apply effect by match name or display name | `compIdentifier`, `layerIdentifier`, `effectName` |
| `ae_set_effect_parameter` | Set parameter value of an applied effect | `compIdentifier`, `layerIdentifier`, `effectIdentifier`, `parameterName`, `value` |
| `ae_remove_effect` | Remove an effect from a layer | `compIdentifier`, `layerIdentifier`, `effectIdentifier` |

### Rendering & Multimodal Visual Feedback
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_export_frame` | Snapshot a single frame as PNG and return base64 preview for multimodal AI inspection | `compIdentifier`, `time?`, `outputPath` |
| `ae_render_queue_add` | Add composition to After Effects Render Queue | `compIdentifier`, `outputPath`, `renderSettingsTemplate?`, `outputModuleTemplate?` |
| `ae_render_composition` | Direct background render via `aerender.exe` with live frame progress tracking | `compName`, `outputPath`, `projectPath?`, `startFrame?`, `endFrame?`, `renderSettingsTemplate?`, `outputModuleTemplate?` |

### Atomic Batching
| Tool Name | Description | Parameters |
|-----------|-------------|------------|
| `ae_batch_commands` | Execute multiple tool actions sequentially inside a single undo group | `undoName`, `commands` (array of `{ tool, args }`) |

---

## 🧪 Testing & Verification

The test suite runs with Vitest and v8 code coverage, strictly enforcing the required thresholds:

```bash
npm test
```

### Coverage Report Summary
- **Statements**: `93.71%` (Threshold: 80%)
- **Lines**: `94.47%` (Threshold: 80%)
- **Functions**: `92.64%` (Threshold: 80%)
- **Branches**: `75.54%` (Threshold: 75%)
- **Tests**: `89 passed (100% pass rate)` across 9 test suites

---

## 🏛️ Architecture & Reliability Guarantees

```
┌─────────────────────────────────────────────────────────────────┐
│     AI Clients: Claude Code / Antigravity / Cursor / CLI        │
└───────────────────────────────┬─────────────────────────────────┘
                                │ JSON-RPC 2.0 (MCP Protocol via Stdio)
┌───────────────────────────────▼─────────────────────────────────┐
│              AfterEffectsMcpServer (server.ts)                  │
├─────────────────────────────────────────────────────────────────┤
│            ToolRegistry & Strict Zod Schema Validators          │
└───────────────┬─────────────────────────────────┬───────────────┘
                │                                 │
     (Production Runtime)                 (Automated Testing/CI)
┌───────────────▼───────────────┐        ┌────────▼──────────────┐
│       AE Execution Bridge     │        │      MockAEBridge     │
│  - CLI Bridge (AfterFX -r)    │        │  - Virtual AE Engine  │
│  - Socket Bridge (TCP :12492) │        │  - State Graph        │
│  - aerender (Batch Renderer)  │        │  - Fast Simulation    │
└───────────────┬───────────────┘        └───────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────────┐
│               Adobe After Effects ExtendScript Preamble         │
│   - JSON2 Serialization & ES3 Polyfills                         │
│   - Safe Error Sandboxing (try/catch -> structured JSON)        │
│   - Automatic Undo Grouping (app.beginUndoGroup)                │
└─────────────────────────────────────────────────────────────────┘
```

1. **Defensive ExtendScript Generation**: All ExtendScript code generated by `ExtendScriptTemplates` is wrapped with JSON2 polyfills, eliminating ES3 engine reference errors.
2. **Reversibility**: AI commands are tagged with meaningful undo names so users can revert actions with a single `Ctrl+Z`.
3. **Multi-Platform Support**: Path detection and execution logic handles both Windows (`AfterFX.exe`, `aerender.exe`) and macOS (`Adobe After Effects.app`, `aerender`).
