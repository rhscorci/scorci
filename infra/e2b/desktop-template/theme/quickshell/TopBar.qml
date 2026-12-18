import QtQuick
import QtQuick.Layouts
import Quickshell

PanelWindow {
    id: bar

    required property Theme theme

    anchors {
        top: true
        left: true
        right: true
    }

    implicitHeight: 36
    exclusiveZone: 36
    color: theme.bgPaper

    SystemClock {
        id: sysClock
        precision: SystemClock.Minutes
    }

    // Bottom 1px border matching --border-subtle
    Rectangle {
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        height: 1
        color: theme.borderSubtle
    }

    Item {
        anchors.fill: parent
        anchors.leftMargin: 16
        anchors.rightMargin: 16

        // Left: brand + subtle quick-launch links
        RowLayout {
            anchors.left: parent.left
            anchors.verticalCenter: parent.verticalCenter
            spacing: 16

            Text {
                text: "scorci"
                color: theme.fgInk
                font.family: theme.fontSans
                font.pixelSize: 12
                font.weight: Font.DemiBold
            }

            Row {
                spacing: 4
                Layout.alignment: Qt.AlignVCenter

                Repeater {
                    model: [
                        { label: "browser", cmd: ["/usr/local/bin/scorci-ensure-browser"] },
                        { label: "terminal", cmd: ["xfce4-terminal"] },
                        { label: "files", cmd: ["pcmanfm", "/home/agent/workspace"] },
                        { label: "notes", cmd: ["xfce4-terminal", "--title=notes", "-e", "bash -lc 'cd /home/agent/notes && exec bash'"] }
                    ]

                    delegate: Rectangle {
                        id: navItem
                        required property var modelData
                        implicitWidth: navLabel.implicitWidth + 14
                        implicitHeight: 24
                        radius: 6
                        color: navMouse.containsMouse ? theme.bgChrome : "transparent"

                        Text {
                            id: navLabel
                            anchors.centerIn: parent
                            text: navItem.modelData.label
                            color: navMouse.containsMouse ? theme.fgInk : theme.fgMuted
                            font.family: theme.fontSans
                            font.pixelSize: 12
                        }

                        MouseArea {
                            id: navMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: Quickshell.execDetached(navItem.modelData.cmd)
                        }
                    }
                }
            }
        }

        // Center: cat-monitor LogoMark
        LogoMark {
            anchors.centerIn: parent
            width: 18
            height: 18
            strokeColor: theme.fgInk
        }

        // Right: clock, Paper/Ink toggle, status pill
        RowLayout {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            spacing: 10

            Text {
                text: Qt.formatDateTime(sysClock.date, "h:mm AP")
                color: theme.fgMuted
                font.family: theme.fontMono
                font.pixelSize: 11
            }

            Rectangle {
                id: toggleBtn
                width: 24
                height: 24
                radius: 6
                color: toggleMouse.containsMouse ? theme.bgChrome : "transparent"

                Canvas {
                    id: modeIcon
                    anchors.centerIn: parent
                    width: 14
                    height: 14

                    property bool isInk: theme.isInk
                    property color iconColor: toggleMouse.containsMouse ? theme.fgInk : theme.fgMuted

                    onIsInkChanged: requestPaint()
                    onIconColorChanged: requestPaint()

                    onPaint: {
                        const ctx = getContext("2d");
                        ctx.reset();
                        ctx.strokeStyle = iconColor;
                        ctx.lineWidth = 1.4;
                        ctx.lineCap = "round";
                        ctx.lineJoin = "round";

                        if (isInk) {
                            // Sun icon (switch back to Paper)
                            ctx.beginPath();
                            ctx.arc(7, 7, 2.8, 0, Math.PI * 2);
                            ctx.stroke();

                            const rays = [
                                [7, 1.4, 7, 2.6], [7, 11.4, 7, 12.6],
                                [1.4, 7, 2.6, 7], [11.4, 7, 12.6, 7],
                                [3.0, 3.0, 3.9, 3.9], [10.1, 10.1, 11.0, 11.0],
                                [11.0, 3.0, 10.1, 3.9], [3.9, 10.1, 3.0, 11.0]
                            ];
                            for (let i = 0; i < rays.length; i++) {
                                ctx.beginPath();
                                ctx.moveTo(rays[i][0], rays[i][1]);
                                ctx.lineTo(rays[i][2], rays[i][3]);
                                ctx.stroke();
                            }
                        } else {
                            // Moon icon (switch to Ink)
                            ctx.beginPath();
                            ctx.arc(7.6, 7.2, 4.6, 0.35 * Math.PI, 1.78 * Math.PI, false);
                            ctx.quadraticCurveTo(6.2, 6.8, 9.6, 11.0);
                            ctx.closePath();
                            ctx.stroke();
                        }
                    }
                }

                MouseArea {
                    id: toggleMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: theme.toggle()
                }
            }

            Rectangle {
                implicitWidth: pillRow.implicitWidth + 14
                implicitHeight: 22
                radius: 11
                color: theme.bgSurface
                border.color: theme.borderSubtle
                border.width: 1

                Row {
                    id: pillRow
                    anchors.centerIn: parent
                    spacing: 6

                    Rectangle {
                        width: 6
                        height: 6
                        radius: 3
                        anchors.verticalCenter: parent.verticalCenter
                        color: theme.statusGreen
                    }

                    Text {
                        text: theme.isInk ? "ink · ready" : "paper · ready"
                        color: theme.accentCobalt
                        font.family: theme.fontMono
                        font.pixelSize: 10
                        font.weight: Font.Medium
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
            }
        }
    }
}
