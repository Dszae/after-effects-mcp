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
    var IS_WINDOWS = $.os.indexOf("Windows") >= 0;
    var UNDO_KEY = IS_WINDOWS ? "Ctrl+Z" : "Cmd+Z";
    var IS_SET_UP = NODE_PATH.indexOf("__") !== 0;

    // app.scheduleTask runs a string of code in the global scope, so the poller is reachable from there.
    var registry = $.global.__aeAgentPanels = $.global.__aeAgentPanels || {};
    var current = null; // the job that is running
    var imageFile = null; // the attached reference image, kept until removed
    var imagePasted = false; // imageFile is the panel's own copy of the clipboard, deleted when replaced
    var IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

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

    var BG = [0.11, 0.12, 0.13], CARD = [0.18, 0.19, 0.21], TEXT = [0.9, 0.92, 0.94], MUTED = [0.53, 0.57, 0.61];
    var ACCENT = [0.18, 0.86, 0.86], INK = [0.03, 0.11, 0.12], GOOD = [0.38, 0.87, 0.58], BAD = [1, 0.46, 0.46];
    var CREDIT = "Made by @dszae";
    var LINKS = [
        { label: "GitHub", url: "https://github.com/Dszae" },
        { label: "Instagram", url: "https://www.instagram.com/dsz.ae/" },
        { label: "X", url: "https://x.com/dszae18" }
    ];

    // After Effects ignores fonts set on static text, so only text drawn in onDraw gets a custom size.
    // drawString puts the middle of capital letters about TEXT_DROP font sizes below the y it is given.
    // shortcut: measured in AE 2024 on Windows at 125% scaling; the macOS value is a guess, re-measure there.
    var TEXT_DROP = IS_WINDOWS ? 1.4 : 0.55;

    function bold(size) {
        return ScriptUI.newFont("dialog", "BOLD", size);
    }

    function paintText(el, rgb) {
        el.graphics.foregroundColor = el.graphics.newPen(el.graphics.PenType.SOLID_COLOR, rgb, 1);
        return el;
    }

    function paintFill(el, rgb) {
        el.graphics.backgroundColor = el.graphics.newBrush(el.graphics.BrushType.SOLID_COLOR, rgb);
        return el;
    }

    /** A button drawn as a rounded pill; look(button) gives [fill, text] colors for its state. ScriptUI redraws it when .enabled changes. */
    function pill(parent, label, width, look) {
        var b = parent.add("button", undefined, label);
        b.preferredSize = [width, 28];
        b.onDraw = function () {
            var g = this.graphics, w = this.size[0], h = this.size[1], c = look(this);
            var brush = g.newBrush(g.BrushType.SOLID_COLOR, c[0]);
            g.newPath(); g.rectPath(0, 0, w, h); g.fillPath(g.newBrush(g.BrushType.SOLID_COLOR, BG));
            // Three separate fills: one path with overlapping shapes can leave even-odd holes.
            g.newPath(); g.ellipsePath(0, 0, h, h); g.fillPath(brush);
            g.newPath(); g.ellipsePath(w - h, 0, h, h); g.fillPath(brush);
            g.newPath(); g.rectPath(h / 2, 0, w - h, h); g.fillPath(brush);
            // measureString ignores its font argument, so this centers by the default font's width.
            g.drawString(this.text, g.newPen(g.PenType.SOLID_COLOR, c[1], 1), (w - g.measureString(this.text)[0]) / 2, h / 2 - TEXT_DROP * 12, bold(12));
        };
        return b;
    }

    function label(parent, text) {
        return paintText(parent.add("statictext", undefined, text), MUTED);
    }

    /** Opens a link in the default browser, or shows it to copy when scripts may not run commands. */
    function openUrl(url) {
        if (scriptingAllowed()) {
            try {
                system.callSystem((IS_WINDOWS ? 'explorer "' : 'open "') + url + '"');
                return;
            } catch (e) {}
        }
        prompt("Open this link in your browser:", url);
    }

    function addLink(parent, link) {
        var t = paintText(parent.add("statictext", undefined, link.label), ACCENT);
        t.helpTip = link.url;
        t.addEventListener("mousedown", function () { openUrl(link.url); });
    }

    var win = (thisObj instanceof Panel) ? thisObj : new Window("palette", "AE Agent", undefined, { resizeable: true });
    win.orientation = "column";
    win.alignChildren = ["fill", "fill"];
    win.margins = [12, 10, 12, 8];
    win.spacing = 8;
    paintFill(win, BG);

    var header = win.add("group");
    header.alignment = ["fill", "top"];
    header.alignChildren = ["left", "center"];
    var title = header.add("group");
    title.preferredSize = [112, 30];
    title.onDraw = function () {
        var g = this.graphics;
        g.drawString("AE AGENT", g.newPen(g.PenType.SOLID_COLOR, ACCENT, 1), 0, this.size[1] / 2 - TEXT_DROP * 20, bold(20));
    };
    paintText(header.add("statictext", undefined, "Describe it. Watch it build."), MUTED);

    var nav = win.add("group");
    nav.alignment = ["fill", "top"];
    nav.spacing = 4;
    var tabLook = function (b) { return b.enabled ? [BG, MUTED] : [CARD, ACCENT]; }; // the open page's tab is the disabled one
    var agentNav = pill(nav, "Agent", 84, tabLook);
    var settingsNav = pill(nav, "Settings", 84, tabLook);

    // ScriptUI has no scrolling container: the pages sit in a group that clips them, and the scrollbar moves them,
    // so a short docked panel can still reach Result while the header and credits stay put.
    var body = win.add("group");
    body.alignment = ["fill", "fill"];
    body.alignChildren = ["fill", "fill"];
    body.spacing = 4;
    var view = body.add("group");
    view.alignment = ["fill", "fill"];
    var scroller = body.add("scrollbar", undefined, 0, 0, 0);
    scroller.alignment = ["right", "fill"];
    scroller.preferredSize.width = 14;
    var pages = view.add("group");
    pages.orientation = "stack";
    pages.alignChildren = ["fill", "fill"];
    var agentTab = pages.add("group");
    var settingsTab = pages.add("group");
    agentTab.orientation = settingsTab.orientation = "column";
    agentTab.alignChildren = settingsTab.alignChildren = ["fill", "top"];
    agentTab.spacing = settingsTab.spacing = 6;

    function showPage(page) {
        agentTab.visible = page === agentTab;
        settingsTab.visible = page === settingsTab;
        agentNav.enabled = page !== agentTab;
        settingsNav.enabled = page !== settingsTab;
    }
    agentNav.onClick = function () { showPage(agentTab); };
    settingsNav.onClick = function () { showPage(settingsTab); };

    label(agentTab, "What should the agent do?");
    var promptBox = agentTab.add("edittext", undefined, "", { multiline: true, wantReturn: true, scrolling: true });
    promptBox.preferredSize = [280, 66];
    promptBox.helpTip = 'For example: Add a white title "Summer Sale" that fades in over the first second. Ctrl+Enter (Cmd+Enter) runs it.';

    var imageRow = agentTab.add("group");
    imageRow.alignment = ["fill", "top"];
    imageRow.alignChildren = ["left", "center"];
    var imageBtn = pill(imageRow, "Add image", 112, function () { return [CARD, TEXT]; });
    imageBtn.helpTip = "Attach a picture of what you want, such as a style frame or a sketch.";
    var pasteBtn = pill(imageRow, "Paste", 72, function () { return [CARD, TEXT]; });
    pasteBtn.helpTip = "Attach the picture on the clipboard, such as a screenshot. Ctrl+Shift+V (Cmd+Shift+V) in the prompt does the same.";
    var imageName = paintText(imageRow.add("statictext", undefined, "", { truncate: "end" }), MUTED);
    imageName.alignment = ["fill", "center"];

    var contextBox = paintText(agentTab.add("checkbox", undefined, "Tell it my active comp and selected layers"), TEXT);
    contextBox.value = getSetting("useContext", "true") === "true";

    var actions = agentTab.add("group");
    actions.orientation = "row";
    actions.alignment = ["fill", "top"];
    actions.alignChildren = ["left", "center"];
    var runBtn = pill(actions, "Run", 96, function (b) { return b.enabled ? [ACCENT, INK] : [CARD, MUTED]; });
    var stopBtn = pill(actions, "Stop", 72, function (b) { return b.enabled ? [CARD, BAD] : [CARD, MUTED]; });
    stopBtn.enabled = false;
    var statusText = actions.add("statictext", undefined, "", { truncate: "end" });
    statusText.alignment = ["fill", "center"];
    statusText.preferredSize.width = 150;

    label(agentTab, "Steps");
    var stepsList = agentTab.add("listbox", undefined, []);
    stepsList.preferredSize = [280, 120];

    label(agentTab, "Result");
    var resultBox = agentTab.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true });
    resultBox.preferredSize = [280, 90];

    label(settingsTab, "AI to use");
    var labels = [];
    for (var p = 0; p < PROVIDERS.length; p++) labels.push(PROVIDERS[p].label);
    var providerList = settingsTab.add("dropdownlist", undefined, labels);
    var keyLabel = label(settingsTab, "API key");
    var keyBox = settingsTab.add("edittext", undefined, "", { noecho: true });
    label(settingsTab, "Model (leave blank for the default)");
    var modelBox = settingsTab.add("edittext", undefined, "");
    var note = paintText(settingsTab.add("statictext", undefined, "", { multiline: true }), MUTED);
    note.preferredSize = [280, 165];

    var rule = paintFill(win.add("group"), CARD);
    rule.alignment = ["fill", "bottom"];
    rule.preferredSize.height = 1;
    var footer = win.add("group");
    footer.alignment = ["fill", "bottom"];
    footer.alignChildren = ["left", "center"];
    footer.spacing = 12;
    paintText(footer.add("statictext", undefined, CREDIT), MUTED);
    for (var l = 0; l < LINKS.length; l++) addLink(footer, LINKS[l]);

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

    function setStatus(text, rgb) {
        paintText(statusText, rgb || MUTED); // before the text, whose change triggers the redraw
        statusText.text = text;
    }

    function setRunning(on) {
        runBtn.enabled = !on;
        stopBtn.enabled = on;
    }

    function showError(message) {
        resultBox.text = message;
        setStatus("Could not run. See Result.", BAD);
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
        if (job.image) removeFile(job.image); // the runner read it when it started
        try {
            showNewSteps(job);
            var nl = out.indexOf("\n");
            var status = nl < 0 ? out : out.substring(0, nl);
            resultBox.text = nl < 0 ? "" : out.substring(nl + 1);
            var secs = Math.round((new Date().getTime() - job.started) / 1000);
            // No chained ?: here: ExtendScript parses a ? b : c ? d : e as (a ? b : c) ? d : e.
            if (status === "OK") setStatus("Done in " + secs + " s. " + UNDO_KEY + " undoes each step.", GOOD);
            else if (status === "STOPPED") setStatus("Stopped.");
            else setStatus("Failed. See Result.", BAD);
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
            setStatus((job.stopAt ? "Stopping... " : "Working... ") + Math.round((now - job.started) / 1000) + " s", ACCENT);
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
            showPage(settingsTab);
            keyBox.active = true;
            setStatus("Add your API key first.", BAD);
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
        // A copy with a plain name, which the runner and the app CLIs can always read.
        var image = "";
        if (imageFile) {
            if (!imageFile.exists) return showError("The attached image was moved or deleted. Attach it again.");
            image = base + ".image." + imageFile.name.match(IMAGE_EXT)[1].toLowerCase();
            if (!imageFile.copy(image)) return showError("Could not copy the image to " + dir.fsName);
        }
        var discard = function () {
            removeFile(base + ".job.json");
            if (image) removeFile(image);
        };
        var job = "{" + '"prompt":' + q(task) + ',"provider":' + q(shownProvider) + ',"apiKey":' + q(key) +
            ',"model":' + q(trim(modelBox.text)) + (context ? ',"context":' + q(context) : "") +
            (image ? ',"image":' + q(image) : "") + "}";
        if (!writeText(base + ".job.json", job)) {
            discard();
            return showError("Could not write to " + dir.fsName);
        }

        stepsList.removeAll();
        resultBox.text = "";
        setStatus("Starting...", ACCENT);
        // Only the job id varies: After Effects mangles non-ASCII text on this command line.
        var out = system.callSystem('"' + NODE_PATH + '" "' + RUNNER_PATH + '" ' + id);
        if (String(out).indexOf("AE_AGENT_STARTED") < 0) {
            discard();
            return showError("Could not start the agent with Node.js at " + NODE_PATH + "." +
                (out ? "\n" + trim(out) : "") +
                "\nIf you moved or updated Node.js or the after-effects-mcp folder, run npm run install-panel again.");
        }
        current = { id: id, base: base, image: image, started: new Date().getTime(), shown: 0, stopAt: 0 };
        registry[id] = poll;
        current.task = app.scheduleTask('$.global.__aeAgentPanels["' + id + '"]()', POLL_MS, true);
        setRunning(true);
        setStatus("Working...", ACCENT);
    }

    function stop() {
        if (!current || current.stopAt) return;
        writeText(current.base + ".stop", "stop");
        current.stopAt = new Date().getTime();
        stopBtn.enabled = false;
        setStatus("Stopping after the current step...", ACCENT);
    }

    function setImage(file, pasted) {
        if (imagePasted && imageFile) imageFile.remove();
        imageFile = file;
        imagePasted = !!pasted;
        imageBtn.text = file ? "Remove image" : "Add image";
        if (!file) imageName.text = "Optional reference to match";
        else imageName.text = pasted ? "Pasted image" : file.displayName;
    }

    /** ScriptUI can't read pictures from the clipboard, so the Node.js helper saves it to the jobs folder. */
    function pasteImage() {
        if (!IS_SET_UP) return showError("This copy of the panel is not set up. In the after-effects-mcp folder run: npm run install-panel. Then restart After Effects.");
        if (!scriptingAllowed()) {
            return showError("Turn on Edit > Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network " +
                "(macOS: After Effects > Settings), then paste again.");
        }
        var name = "paste-" + new Date().getTime();
        var out = String(system.callSystem('"' + NODE_PATH + '" "' + RUNNER_PATH + '" --paste ' + name));
        if (out.indexOf("AE_AGENT_PASTED") >= 0) {
            setImage(new File(JOBS_DIR + "/" + name + ".png"), true);
            setStatus("Image pasted.");
        } else if (out.indexOf("AE_AGENT_NO_IMAGE") >= 0) {
            setStatus("No picture on the clipboard. Copy one first.", BAD);
        } else {
            resultBox.text = "Could not paste the image. " + trim(out);
            setStatus("Could not paste. See Result.", BAD);
        }
    }

    imageBtn.onClick = function () {
        if (imageFile) return setImage(null);
        var file = File.openDialog("Choose a reference image", IS_WINDOWS ? "Images:*.png;*.jpg;*.jpeg;*.webp;*.gif" : function (f) {
            return f instanceof Folder || IMAGE_EXT.test(f.name);
        });
        if (!file) return;
        if (!IMAGE_EXT.test(file.name)) return setStatus("Pick a PNG, JPG, WebP or GIF image.", BAD);
        setImage(file);
    };
    pasteBtn.onClick = pasteImage;
    runBtn.onClick = run;
    stopBtn.onClick = stop;
    promptBox.addEventListener("keydown", function (e) {
        if (e.keyName === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            run();
        } else if (e.keyName === "V" && e.shiftKey && (e.ctrlKey || e.metaKey)) {
            e.preventDefault(); // plain Ctrl+V still pastes text
            pasteImage();
        }
    });

    cleanOldJobs();
    setImage(null);
    showProviderHelp();
    if (!IS_SET_UP) setStatus("Not set up yet: run npm run install-panel.", BAD);
    else if (needsKey()) setStatus("Add your API key in Settings.");
    else setStatus("Ready.");
    showPage(IS_SET_UP && needsKey() ? settingsTab : agentTab);

    /** Gives the pages their full height inside the clipping view and sets how far the scrollbar can move them. */
    function fitScroll() {
        // The layout shrinks body to the space left but keeps its children at full height; fit them to body.
        view.size = [view.size.width, body.size.height];
        scroller.size = [scroller.size.width, body.size.height];
        scroller.location = [scroller.location.x, 0];
        var full = pages.preferredSize.height;
        scroller.maxvalue = Math.max(0, full - view.size.height);
        scroller.value = Math.min(scroller.value, scroller.maxvalue);
        scroller.stepdelta = 24;
        scroller.jumpdelta = Math.max(24, view.size.height - 24);
        scroller.visible = scroller.maxvalue > 0;
        pages.size = [view.size.width, full];
        pages.location = [0, -scroller.value];
    }
    scroller.onChanging = scroller.onChange = function () {
        pages.location = [0, -Math.round(this.value)];
    };

    win.onResizing = win.onResize = function () {
        this.layout.resize();
        fitScroll();
    };
    if (win instanceof Window) {
        win.center();
        win.show();
    } else {
        win.layout.layout(true);
        win.layout.resize();
    }
    fitScroll();
})(this);
