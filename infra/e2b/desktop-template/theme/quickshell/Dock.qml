import QtQuick
import QtQuick.Layouts
import Quickshell

PanelWindow {
    id: dock

    required property Theme theme

    anchors {
        bottom: true
    }

    margins {
        bottom: 10
    }

    exclusiveZone: 0
    implicitWidth: dockFrame.implicitWidth + 4
    implicitHeight: dockFrame.implicitHeight + 4
    color: "transparent"

    Rectangle {
        id: dockFrame
        anchors.centerIn: parent
        implicitWidth: dockRow.implicitWidth + 16
        implicitHeight: 40
        radius: 12
        color: theme.bgSurface
        border.color: theme.borderSubtle
        border.width: 1

        RowLayout {
            id: dockRow
            anchors.centerIn: parent
            spacing: 6

            Repeater {
                model: [
                    { id: "browser", label: "Browser", accent: "#2b6ce6", action: "exec", cmd: ["/usr/local/bin/scorci-ensure-browser"] },
                    { id: "terminal", label: "Terminal", accent: "#161b22", action: "exec", cmd: ["xfce4-terminal"] },
                    { id: "files", label: "Workspace", accent: "#4b9cd3", action: "exec", cmd: ["pcmanfm", "/home/agent/workspace"] },
                    { id: "notes", label: "Notes", accent: "#d92b2b", action: "exec", cmd: ["xfce4-terminal", "--title=notes", "-e", "bash -lc 'cd /home/agent/notes && exec bash'"] },
                    { id: "theme", label: "Theme", accent: "#2442d8", action: "theme", cmd: [] }
                ]

                delegate: Rectangle {
                    id: dockBtn
                    required property var modelData
                    implicitWidth: btnContent.implicitWidth + 16
                    implicitHeight: 28
                    radius: 8
                    color: btnMouse.containsMouse ? theme.bgChrome : "transparent"
                    border.color: btnMouse.containsMouse ? theme.borderSubtle : "transparent"
                    border.width: 1

                    Row {
                        id: btnContent
                        anchors.centerIn: parent
                        spacing: 6

                        Rectangle {
                            width: 7
                            height: 7
                            radius: 3.5
                            anchors.verticalCenter: parent.verticalCenter
                            color: dockBtn.modelData.id === "terminal"
                                ? theme.fgInk
                                : (dockBtn.modelData.id === "browser" ? theme.accentCobalt : dockBtn.modelData.accent)
                        }

                        Text {
                            text: dockBtn.modelData.id === "theme"
                                ? (theme.isInk ? "Paper" : "Ink")
                                : dockBtn.modelData.label
                            color: btnMouse.containsMouse ? theme.fgInk : theme.fgMuted
                            font.family: theme.fontSans
                            font.pixelSize: 12
                            font.weight: Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        id: btnMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            if (dockBtn.modelData.action === "theme") {
                                theme.toggle();
                            } else {
                                Quickshell.execDetached(dockBtn.modelData.cmd);
                            }
                        }
                    }
                }
            }
        }
    }
}
