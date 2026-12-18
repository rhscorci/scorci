import QtQuick
import Quickshell
import Quickshell.Io

QtObject {
    id: root

    property string mode: "paper"
    readonly property bool isInk: mode === "ink"

    // Design tokens matching app/(marketing)/marketing.css
    readonly property color bgPaper: isInk ? "#12151b" : "#faf9f5"
    readonly property color bgSurface: isInk ? "#1a1f28" : "#ffffff"
    readonly property color bgChrome: isInk ? "#212733" : "#f3f2ec"
    readonly property color fgInk: isInk ? "#f2f1ec" : "#161b22"
    readonly property color fgMuted: isInk ? "#98a2b3" : "#5c6776"
    readonly property color borderSubtle: isInk ? "#2c323d" : "#dcdcd6"
    readonly property color borderStrong: isInk ? "#434954" : "#c4c4be"
    readonly property color accentSky: "#4b9cd3"
    readonly property color accentCobalt: isInk ? "#5b94ff" : "#2b6ce6"
    readonly property color accentCrimson: isInk ? "#f25c5c" : "#d92b2b"
    readonly property color accentPen: isInk ? "#7ba4ff" : "#2442d8"
    readonly property color statusGreen: "#28c840"

    readonly property string fontSans: "Inter"
    readonly property string fontMono: "JetBrains Mono"

    function toggle() {
        const next = isInk ? "paper" : "ink";
        root.mode = next;
        Quickshell.execDetached(["/usr/local/bin/scorci-theme", next]);
    }

    property Process stateReader: Process {
        id: stateReader
        command: ["sh", "-c", "cat \"$HOME/.config/scorci/theme\" 2>/dev/null || echo paper"]
        running: true

        stdout: StdioCollector {
            onStreamFinished: {
                const value = this.text.trim();
                if (value === "ink" || value === "paper") {
                    if (root.mode !== value) {
                        root.mode = value;
                    }
                }
            }
        }
    }

    property Timer pollTimer: Timer {
        interval: 2000
        running: true
        repeat: true
        onTriggered: {
            if (!stateReader.running) {
                stateReader.running = true;
            }
        }
    }
}
