/*
 * AE Agent: type what you want and an AI agent does it in this After Effects.
 * Part of after-effects-mcp. Install it with `npm run install-panel`, which fills in the three paths below,
 * then open it from the Window menu.
 *
 * How it works: the prompt goes to a small Node.js process (dist/agent/panel-cli.js) that runs the agent
 * in the background and drives After Effects through the same tools as the MCP server. The panel follows
 * its progress through files in JOBS_DIR, so After Effects stays responsive.
 */
(function (thisObj) {
    var NODE_PATH = "__NODE_PATH__";
    var RUNNER_PATH = "__RUNNER_PATH__";
    var JOBS_DIR = "__JOBS_DIR__";

    var SETTINGS = "AE Agent";
    // The first three use an app the user is signed in to (their own subscription); the rest need an API key.
    var PROVIDERS = [
        { id: "claude-code", label: "Claude (your Claude Code sign-in)", app: "Claude Code", command: "claude" },
        { id: "codex", label: "ChatGPT (your Codex sign-in)", app: "Codex", command: "codex" },
        { id: "antigravity", label: "Antigravity (your Google sign-in)", app: "Antigravity", command: "agy" },
        { id: "anthropic", label: "Anthropic API key" },
        { id: "openai", label: "OpenAI API key" },
        { id: "gemini", label: "Google Gemini API key" }
    ];
    var POLL_MS = 500;
    var START_TIMEOUT_MS = 20000;
    var STOP_TIMEOUT_MS = 20000;
    var UNDO_KEY = $.os.indexOf("Windows") >= 0 ? "Ctrl+Z" : "Cmd+Z";
    var IS_SET_UP = NODE_PATH.indexOf("__") !== 0;

    // app.scheduleTask runs a string of code in the global scope, so the poller is reachable from there.
    var registry = $.global.__aeAgentPanels = $.global.__aeAgentPanels || {};
    var current = null; // the job that is running

    // ---------- helpers ----------

    function trim(s) {
        return String(s).replace(/^\s+|\s+$/g, "");
    }

    /** JSON string with everything outside printable ASCII escaped, so the job file is plain ASCII. */
    function q(s) {
        return '"' + String(s).replace(/[^\x20-\x7e]|["\\]/g, function (c) {
            return "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4);
        }) + '"';
    }

    function readText(path) {
        var f = new File(path);
        if (!f.exists) return null;
        f.encoding = "UTF-8";
        if (!f.open("r")) return null;
        var s = f.read();
        f.close();
        return s;
    }

    function writeText(path, text) {
        var f = new File(path);
        f.encoding = "UTF-8";
        if (!f.open("w")) return false;
        var ok = f.write(text);
        f.close();
        return ok;
    }

    function removeFile(path) {
        var f = new File(path);
        if (f.exists) f.remove();
    }

    function getSetting(key, fallback) {
        return app.settings.haveSetting(SETTINGS, key) ? app.settings.getSetting(SETTINGS, key) : fallback;
    }

    function setSetting(key, value) {
        app.settings.saveSetting(SETTINGS, key, String(value));
    }

    function round(n) {
        return Math.round(n * 1000) / 1000;
    }

    /** Without this preference After Effects blocks file writes and system.callSystem. */
    function scriptingAllowed() {
        var key = "Pref_SCRIPTING_FILE_NETWORK_SECURITY";
        var sections = ["Main Pref Section v2", "Main Pref Section"];
        for (var i = 0; i < sections.length; i++) {
            try {
                if (app.preferences.havePref(sections[i], key)) {
                    return app.preferences.getPrefAsLong(sections[i], key) === 1;
                }
            } catch (e) {}
        }
        return true; // could not tell; writing the job file fails clearly if it is off
    }

    function describeSelection() {
        var comp = app.project ? app.project.activeItem : null;
        if (!(comp instanceof CompItem)) return "No composition is active.";
        var text = 'Active composition "' + comp.name + '" (' + comp.width + "x" + comp.height + ", " +
            round(comp.frameRate) + " fps, " + round(comp.duration) + " s long), current time " + round(comp.time) + " s.";
        var layers = comp.selectedLayers;
        var names = [];
        for (var i = 0; i < layers.length; i++) names.push(layers[i].index + ' "' + layers[i].name + '"');
        return text + (names.length ? " Selected layers (index and name): " + names.join(", ") + "." : " No layers are selected.");
    }

    /** Deletes job files left over from crashes, including any job file that still holds a key. */
    function cleanOldJobs() {
        try {
            var dir = new Folder(JOBS_DIR);
            if (!dir.exists) return;
            var files = dir.getFiles();
            var dayAgo = new Date().getTime() - 86400000;
            for (var i = 0; i < files.length; i++) {
                if (files[i] instanceof File && files[i].modified && files[i].modified.getTime() < dayAgo) files[i].remove();
            }
        } catch (e) {}
    }

    // ---------- UI ----------

    var win = (thisObj instanceof Panel) ? thisObj : new Window("palette", "AE Agent", undefined, { resizeable: true });
    win.orientation = "column";
    win.alignChildren = ["fill", "fill"];
    win.margins = 6;

    var tabs = win.add("tabbedpanel");
    tabs.alignChildren = ["fill", "fill"];
    var agentTab = tabs.add("tab", undefined, "Agent");
    var settingsTab = tabs.add("tab", undefined, "Settings");
    agentTab.orientation = settingsTab.orientation = "column";
    agentTab.alignChildren = settingsTab.alignChildren = ["fill", "top"];
    agentTab.margins = settingsTab.margins = 10;
    agentTab.spacing = settingsTab.spacing = 6;

    agentTab.add("statictext", undefined, "What should the agent do?");
    var promptBox = agentTab.add("edittext", undefined, "", { multiline: true, wantReturn: true, scrolling: true });
    promptBox.preferredSize = [280, 66];
    promptBox.helpTip = 'For example: Add a white title "Summer Sale" that fades in over the first second. Ctrl+Enter (Cmd+Enter) runs it.';

    var contextBox = agentTab.add("checkbox", undefined, "Tell it my active comp and selected layers");
    contextBox.value = getSetting("useContext", "true") === "true";

    var actions = agentTab.add("group");
    actions.orientation = "row";
    actions.alignment = ["fill", "top"];
    actions.alignChildren = ["left", "center"];
    var runBtn = actions.add("button", undefined, "Run");
    var stopBtn = actions.add("button", undefined, "Stop");
    stopBtn.enabled = false;
    var statusText = actions.add("statictext", undefined, "", { truncate: "end" });
    statusText.alignment = ["fill", "center"];
    statusText.preferredSize.width = 150;

    agentTab.add("statictext", undefined, "Steps");
    var stepsList = agentTab.add("listbox", undefined, []);
    stepsList.preferredSize = [280, 120];

    agentTab.add("statictext", undefined, "Result");
    var resultBox = agentTab.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true });
    resultBox.preferredSize = [280, 90];

    settingsTab.add("statictext", undefined, "AI to use");
    var labels = [];
    for (var p = 0; p < PROVIDERS.length; p++) labels.push(PROVIDERS[p].label);
    var providerList = settingsTab.add("dropdownlist", undefined, labels);
    var keyLabel = settingsTab.add("statictext", undefined, "API key");
    var keyBox = settingsTab.add("edittext", undefined, "", { noecho: true });
    settingsTab.add("statictext", undefined, "Model (leave blank for the default)");
    var modelBox = settingsTab.add("edittext", undefined, "");
    var note = settingsTab.add("statictext", undefined, "", { multiline: true });
    note.preferredSize = [280, 165];

    // ---------- settings ----------

    var shownProvider = getSetting("provider", "claude-code");
    var shownIndex = 0;
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === shownProvider) shownIndex = i;
    shownProvider = PROVIDERS[shownIndex].id;
    providerList.selection = shownIndex;
    keyBox.text = getSetting("apiKey_" + shownProvider, "");
    modelBox.text = getSetting("model_" + shownProvider, "");

    function providerInfo() {
        for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === shownProvider) return PROVIDERS[i];
        return PROVIDERS[0];
    }

    /** Sign-in apps need no key; show how to set them up instead. */
    function showProviderHelp() {
        var info = providerInfo();
        keyBox.enabled = keyLabel.enabled = !info.app;
        var pref = "\n\nAlso needs Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network.";
        if (info.app) {
            note.text = "Uses " + info.app + " signed in on this computer, with your own subscription. No key needed, and your login stays in " +
                info.app + ".\n\nFirst time: install " + info.app + ", run " + info.command + " once in a terminal to sign in, " +
                "then run npm run install-panel again." + pref;
        } else {
            note.text = "Your key is saved in After Effects' preferences on this computer and sent only to this provider." + pref;
        }
    }

    function needsKey() {
        return !providerInfo().app && !trim(keyBox.text);
    }

    function saveFields() {
        setSetting("provider", shownProvider);
        setSetting("apiKey_" + shownProvider, trim(keyBox.text));
        setSetting("model_" + shownProvider, trim(modelBox.text));
        setSetting("useContext", contextBox.value ? "true" : "false");
    }

    providerList.onChange = function () {
        if (!providerList.selection) return;
        saveFields(); // the fields still belong to the previous provider
        shownProvider = PROVIDERS[providerList.selection.index].id;
        keyBox.text = getSetting("apiKey_" + shownProvider, "");
        modelBox.text = getSetting("model_" + shownProvider, "");
        setSetting("provider", shownProvider);
        showProviderHelp();
        if (!current) setStatus(needsKey() ? "Add your API key in Settings." : "Ready.");
    };
    keyBox.onChange = modelBox.onChange = saveFields;
    contextBox.onClick = saveFields;

    // ---------- running a job ----------

    function setStatus(text) {
        statusText.text = text;
    }

    function setRunning(on) {
        runBtn.enabled = !on;
        stopBtn.enabled = on;
    }

    function showError(message) {
        resultBox.text = message;
        setStatus("Could not run. See Result.");
    }

    function showNewSteps(job) {
        var log = readText(job.base + ".log");
        if (log === null) return false;
        var lines = log.split("\n"); // the last piece is an unfinished line (or empty)
        for (var i = job.shown; i < lines.length - 1; i++) stepsList.add("item", lines[i]);
        if (lines.length - 1 > job.shown) {
            job.shown = lines.length - 1;
            stepsList.revealItem(stepsList.items[stepsList.items.length - 1]);
        }
        return true;
    }

    function finish(out, fromRunner) {
        var job = current;
        if (!job) return;
        current = null;
        try { app.cancelTask(job.task); } catch (e) {}
        delete registry[job.id];
        var cleanup = fromRunner ? [".job.json", ".log", ".out", ".stop"] : [".job.json"];
        try {
            showNewSteps(job);
            var nl = out.indexOf("\n");
            var status = nl < 0 ? out : out.substring(0, nl);
            resultBox.text = nl < 0 ? "" : out.substring(nl + 1);
            var secs = Math.round((new Date().getTime() - job.started) / 1000);
            // No chained ?: here: ExtendScript parses a ? b : c ? d : e as (a ? b : c) ? d : e.
            if (status === "OK") setStatus("Done in " + secs + " s. " + UNDO_KEY + " undoes each step.");
            else if (status === "STOPPED") setStatus("Stopped.");
            else setStatus("Failed. See Result.");
            setRunning(false);
        } catch (e) {} // the panel was closed while the agent ran
        for (var i = 0; i < cleanup.length; i++) removeFile(job.base + cleanup[i]);
    }

    function poll() {
        var job = current;
        if (!job) return;
        try {
            var started = showNewSteps(job);
            var out = readText(job.base + ".out");
            if (out !== null) return finish(out, true);
            var now = new Date().getTime();
            if (!started && now - job.started > START_TIMEOUT_MS) {
                return finish("ERROR\nThe agent did not start. In the after-effects-mcp folder run npm run install-panel, then restart After Effects.", false);
            }
            if (job.stopAt && now - job.stopAt > STOP_TIMEOUT_MS) {
                // The agent is still waiting on the AI provider; it stops before its next step.
                return finish("STOPPED\nStopped. The agent will not run any more steps.", false);
            }
            setStatus((job.stopAt ? "Stopping... " : "Working... ") + Math.round((now - job.started) / 1000) + " s");
        } catch (e) {
            finish("ERROR\n" + e.toString(), false);
        }
    }

    function run() {
        if (current) return;
        if (!IS_SET_UP) {
            return showError("This copy of the panel is not set up. In the after-effects-mcp folder run: npm run install-panel. Then restart After Effects.");
        }
        var task = trim(promptBox.text);
        if (!task) {
            setStatus("Type what you want first.");
            promptBox.active = true;
            return;
        }
        saveFields();
        if (needsKey()) {
            tabs.selection = settingsTab;
            keyBox.active = true;
            setStatus("Add your API key first.");
            return;
        }
        var key = providerInfo().app ? "" : trim(keyBox.text);
        if (!scriptingAllowed()) {
            return showError("Turn on Edit > Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network " +
                "(macOS: After Effects > Settings), then press Run again.");
        }

        var dir = new Folder(JOBS_DIR);
        if (!dir.exists && !dir.create()) return showError("Could not create the folder " + dir.fsName);
        var id = new Date().getTime() + "-" + Math.floor(Math.random() * 1000000);
        var base = JOBS_DIR + "/" + id;
        var context = "";
        if (contextBox.value) {
            try { context = describeSelection(); } catch (e) {}
        }
        var job = "{" + '"prompt":' + q(task) + ',"provider":' + q(shownProvider) + ',"apiKey":' + q(key) +
            ',"model":' + q(trim(modelBox.text)) + (context ? ',"context":' + q(context) : "") + "}";
        if (!writeText(base + ".job.json", job)) return showError("Could not write to " + dir.fsName);

        stepsList.removeAll();
        resultBox.text = "";
        setStatus("Starting...");
        // Only the job id varies: After Effects mangles non-ASCII text on this command line.
        var out = system.callSystem('"' + NODE_PATH + '" "' + RUNNER_PATH + '" ' + id);
        if (String(out).indexOf("AE_AGENT_STARTED") < 0) {
            removeFile(base + ".job.json");
            return showError("Could not start the agent with Node.js at " + NODE_PATH + "." +
                (out ? "\n" + trim(out) : "") +
                "\nIf you moved or updated Node.js or the after-effects-mcp folder, run npm run install-panel again.");
        }
        current = { id: id, base: base, started: new Date().getTime(), shown: 0, stopAt: 0 };
        registry[id] = poll;
        current.task = app.scheduleTask('$.global.__aeAgentPanels["' + id + '"]()', POLL_MS, true);
        setRunning(true);
        setStatus("Working...");
    }

    function stop() {
        if (!current || current.stopAt) return;
        writeText(current.base + ".stop", "stop");
        current.stopAt = new Date().getTime();
        stopBtn.enabled = false;
        setStatus("Stopping after the current step...");
    }

    runBtn.onClick = run;
    stopBtn.onClick = stop;
    promptBox.addEventListener("keydown", function (e) {
        if (e.keyName === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            run();
        }
    });

    cleanOldJobs();
    showProviderHelp();
    if (!IS_SET_UP) setStatus("Not set up yet: run npm run install-panel.");
    else if (needsKey()) setStatus("Add your API key in Settings.");
    else setStatus("Ready.");
    // ScriptUI draws the last-added tab until a selection is set explicitly.
    tabs.selection = IS_SET_UP && needsKey() ? settingsTab : agentTab;

    win.onResizing = win.onResize = function () {
        this.layout.resize();
    };
    if (win instanceof Window) {
        win.center();
        win.show();
    } else {
        win.layout.layout(true);
        win.layout.resize();
    }
})(this);
