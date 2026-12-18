import QtQuick

Canvas {
    id: canvas

    property color strokeColor: "#161b22"
    implicitWidth: 18
    implicitHeight: 18

    onStrokeColorChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    onPaint: {
        const ctx = getContext("2d");
        ctx.reset();
        const scale = Math.min(width, height) / 32.0;
        ctx.scale(scale, scale);

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.1;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // M5 10 L7 5 L12 9 H20 L25 5 L27 10 V22 C27 24.2 25.2 26 23 26 H9 C6.8 26 5 24.2 5 22 Z
        ctx.beginPath();
        ctx.moveTo(5, 10);
        ctx.lineTo(7, 5);
        ctx.lineTo(12, 9);
        ctx.lineTo(20, 9);
        ctx.lineTo(25, 5);
        ctx.lineTo(27, 10);
        ctx.lineTo(27, 22);
        ctx.bezierCurveTo(27, 24.2, 25.2, 26, 23, 26);
        ctx.lineTo(9, 26);
        ctx.bezierCurveTo(6.8, 26, 5, 24.2, 5, 22);
        ctx.closePath();
        ctx.stroke();

        // Eyes: M11 16.5 V17.5 and M21 16.5 V17.5
        ctx.beginPath();
        ctx.moveTo(11, 16.5);
        ctx.lineTo(11, 17.5);
        ctx.moveTo(21, 16.5);
        ctx.lineTo(21, 17.5);
        ctx.stroke();

        // Smile: M14.5 20 Q16 21.5 17.5 20
        ctx.beginPath();
        ctx.moveTo(14.5, 20);
        ctx.quadraticCurveTo(16, 21.5, 17.5, 20);
        ctx.stroke();
    }
}
