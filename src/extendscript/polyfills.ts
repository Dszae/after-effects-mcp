/**
 * ExtendScript Preamble Polyfills
 * Includes robust JSON2 serializer/parser compatible with Adobe ExtendScript (ES3).
 */
export const EXTENDSCRIPT_POLYFILLS = `
// ExtendScript JSON2 Polyfill
if (typeof JSON !== 'object') {
    JSON = {};
}
(function () {
    'use strict';
    var rx_one = /^[\\],:{}\\s]*$/;
    var rx_two = /\\\\(?:["\\\\\\/bfnrt]|u[0-9a-fA-F]{4})/g;
    var rx_three = /"[^"\\\\\\n\\r]*"|true|false|null|-?\\d+(?:\\.\\d*)?(?:[eE][+\\-]?\\d+)?/g;
    var rx_four = /(?:^|:|,)(?:\\s*\\[)+/g;
    var rx_escapable = /[\\\\\\"\\u0000-\\u001f\\u007f-\\u009f\\u00ad\\u0600-\\u0604\\u070f\\u17b4\\u17b5\\u200c-\\u200f\\u2028-\\u202f\\u2060-\\u206f\\ufeff\\ufff0-\\uffff]/g;
    var meta = {
        '\\b': '\\\\b',
        '\\t': '\\\\t',
        '\\n': '\\\\n',
        '\\f': '\\\\f',
        '\\r': '\\\\r',
        '"': '\\\\"',
        '\\\\': '\\\\\\\\'
    };

    function f(n) {
        return (n < 10) ? '0' + n : n;
    }

    function quote(string) {
        rx_escapable.lastIndex = 0;
        return rx_escapable.test(string) ? '"' + string.replace(rx_escapable, function (a) {
            var c = meta[a];
            return typeof c === 'string' ? c : '\\\\u' + ('0000' + a.charCodeAt(0).toString(16)).slice(-4);
        }) + '"' : '"' + string + '"';
    }

    function str(key, holder) {
        var i, k, v, length, mind = '', partial, value = holder[key];
        if (value && typeof value === 'object' && typeof value.toJSON === 'function') {
            value = value.toJSON(key);
        }
        switch (typeof value) {
            case 'string':
                return quote(value);
            case 'number':
                return isFinite(value) ? String(value) : 'null';
            case 'boolean':
            case 'null':
                return String(value);
            case 'object':
                if (!value) return 'null';
                partial = [];
                if (Object.prototype.toString.apply(value) === '[object Array]') {
                    length = value.length;
                    for (i = 0; i < length; i += 1) {
                        partial[i] = str(i, value) || 'null';
                    }
                    return partial.length === 0 ? '[]' : '[' + partial.join(',') + ']';
                }
                for (k in value) {
                    if (Object.prototype.hasOwnProperty.call(value, k)) {
                        v = str(k, value);
                        if (v) {
                            partial.push(quote(k) + ':' + v);
                        }
                    }
                }
                return partial.length === 0 ? '{}' : '{' + partial.join(',') + '}';
        }
    }

    if (typeof JSON.stringify !== 'function') {
        JSON.stringify = function (value) {
            return str('', {'': value});
        };
    }

    if (typeof JSON.parse !== 'function') {
        JSON.parse = function (text) {
            var j;
            function walk(holder, key) {
                var k, v, value = holder[key];
                if (value && typeof value === 'object') {
                    for (k in value) {
                        if (Object.prototype.hasOwnProperty.call(value, k)) {
                            v = walk(value, k);
                            if (v !== undefined) {
                                value[k] = v;
                            } else {
                                delete value[k];
                            }
                        }
                    }
                }
                return value;
            }
            text = String(text);
            rx_escapable.lastIndex = 0;
            if (rx_one.test(text.replace(rx_two, '@').replace(rx_three, ']').replace(rx_four, ''))) {
                j = eval('(' + text + ')');
                return typeof reviver === 'function' ? walk({'': j}, '') : j;
            }
            throw new SyntaxError('JSON.parse error');
        };
    }
}());
`;

/**
 * Wraps user ExtendScript code with JSON serialization, undo grouping, and robust error catching.
 */
export function wrapExtendScript(
  code: string,
  options: {
    undoGroupName?: string;
    outputPath?: string;
    /** If this file exists when AE finally runs the script, the caller gave up: clean up and do nothing. */
    cancelPath?: string;
    scriptPath?: string;
  } = {}
): string {
  const undoName = options.undoGroupName ? JSON.stringify(options.undoGroupName) : '"MCP Action"';
  const outputPath = options.outputPath ? JSON.stringify(options.outputPath) : 'null';
  const removeSelf = options.scriptPath ? `try { new File(${JSON.stringify(options.scriptPath)}).remove(); } catch (e) {}` : '';
  const cancelCheck = options.cancelPath
    ? `
    var __ae_cancel = new File(${JSON.stringify(options.cancelPath)});
    if (__ae_cancel.exists) {
        __ae_cancel.remove();
        ${removeSelf}
        return null;
    }`
    : '';
  // The caller timed out while this script was still running: nobody will read the result.
  const abandonedCheck = options.cancelPath
    ? `
    if (__ae_cancel.exists) {
        __ae_cancel.remove();
        ${removeSelf}
        return __ae_jsonOutput;
    }`
    : '';

  return `
(function() {${cancelCheck}
    ${EXTENDSCRIPT_POLYFILLS}

    var __ae_result = {
        success: false,
        data: null,
        error: null
    };

    var __ae_outputPath = ${outputPath};
    var __ae_undoActive = false;
    var __ae_dialogsSuppressed = false;

    try {
        // Warnings (missing fonts/footage, conversions) would otherwise pop modal dialogs and block AE.
        if (app && app.beginSuppressDialogs) {
            app.beginSuppressDialogs();
            __ae_dialogsSuppressed = true;
        }
        if (app && app.project && ${undoName} !== null) {
            app.beginUndoGroup(${undoName});
            __ae_undoActive = true;
        }

        var __ae_userFunc = function() {
            ${code}
        };

        var __ae_exec_return = __ae_userFunc();
        __ae_result.success = true;
        __ae_result.data = (__ae_exec_return === undefined) ? null : __ae_exec_return;

    } catch (err) {
        __ae_result.success = false;
        __ae_result.error = {
            message: err.toString(),
            line: err.line || null,
            fileName: err.fileName || null
        };
    } finally {
        if (__ae_undoActive && app && app.project) {
            app.endUndoGroup();
        }
        if (__ae_dialogsSuppressed) {
            app.endSuppressDialogs(false);
        }
    }

    var __ae_jsonOutput = JSON.stringify(__ae_result);
${abandonedCheck}

    if (__ae_outputPath) {
        try {
            var __ae_outFile = new File(__ae_outputPath);
            __ae_outFile.encoding = "UTF-8";
            if (__ae_outFile.open("w")) {
                __ae_outFile.write(__ae_jsonOutput);
                __ae_outFile.close();
            }
        } catch(writeErr) {
            // fallback
        }
    }

    return __ae_jsonOutput;
})();
`;
}
