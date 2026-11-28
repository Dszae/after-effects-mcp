/**
 * Antigravity After Effects Socket Bridge Listener
 * Persistent ExtendScript bridge connecting AE to the MCP server.
 */
#target aftereffects

(function () {
    var HOST = "127.0.0.1";
    var PORT = 12492;
    var socket = new Socket();

    function log(msg) {
        $.writeln("[AE-MCP Bridge] " + msg);
    }

    function connectBridge() {
        if (!socket.connected) {
            if (socket.open(HOST + ":" + PORT, "UTF-8")) {
                log("Connected to MCP Bridge at " + HOST + ":" + PORT);
                pollSocket();
            } else {
                // Retry in 3 seconds
                app.scheduleTask("connectBridge()", 3000, false);
            }
        }
    }

    function pollSocket() {
        if (!socket.connected) {
            connectBridge();
            return;
        }

        try {
            var line = socket.read();
            if (line && line.length > 0) {
                var response;
                try {
                    var result = eval(line);
                    response = JSON.stringify({ success: true, data: result });
                } catch (e) {
                    response = JSON.stringify({
                        success: false,
                        error: { message: e.toString(), line: e.line }
                    });
                }
                socket.writeln(response);
            }
        } catch (err) {
            log("Poll error: " + err);
        }

        app.scheduleTask("pollSocket()", 100, false);
    }

    connectBridge();
})();
