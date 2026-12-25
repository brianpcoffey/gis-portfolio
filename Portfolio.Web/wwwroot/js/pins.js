// window.PortfolioPins — the pins on the maps: a balloon with a sign or a number, a round stop, and the dot of a starting point.
// The same drawing serves Leaflet (marker) and ArcGIS (picture).
(function (g) {
    "use strict";

    // Signs on a 24 x 24 field, drawn as white lines.
    var SIGNS = {
        flag: '<path d="M7 20.5V4.5c4-2.4 6.5 2 11 0v8.5c-4.5 2-7-2.4-11 0"/>',
        house: '<path d="M4 11.5L12 4.5l8 7M6.5 10v9h11v-9"/>',
        depot: '<path d="M3.5 20V9.5L12 5l8.5 4.5V20M8 20v-7h8v7M8 16.5h8"/>',
        cross: '<path d="M12 5v14M5 12h14" stroke-width="5"/>',
        box: '<path d="M12 4l7.5 4v8L12 20l-7.5-4V8zM4.5 8L12 12l7.5-4M12 12v8"/>',
        dot: '<circle cx="12" cy="12" r="4.5" fill="#fff" stroke="none"/>'
    };

    function open(w, h) {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">';
    }

    function number(text, x, y, size) {
        return '<text x="' + x + '" y="' + y + '" text-anchor="middle" fill="#fff" font-family="ui-rounded, system-ui, sans-serif" font-weight="700" font-size="' +
            size + '">' + text + "</text>";
    }

    // Its tip is the place. `sign` is one of SIGNS or a number.
    function balloon(color, sign) {
        var inner = SIGNS[sign]
            ? '<g transform="translate(9.5 8.5) scale(.875)" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' + SIGNS[sign] + "</g>"
            : number(Number(sign), 20, 25, String(sign).length > 1 ? 15 : 17);
        return open(40, 50) +
            '<ellipse cx="20" cy="46.5" rx="6" ry="2.2" fill="#000" fill-opacity=".22"/>' +
            '<path d="M20 46c-1 0-1.5-.6-2-1.7C15.8 39.5 4 34.5 4 19a16 16 0 0 1 32 0c0 15.5-11.8 20.5-14 25.3-.5 1.1-1 1.7-2 1.7z" fill="' + color + '" stroke="#fff" stroke-width="2"/>' +
            inner + "</svg>";
    }

    function stop(color, text) {
        return open(26, 26) + '<circle cx="13" cy="13" r="11" fill="' + color + '" stroke="#fff" stroke-width="2.5"/>' +
            number(Number(text), 13, 17, 11.5) + "</svg>";
    }

    // marker([lat, lng], { kind: "balloon" | "stop" | "here", color, sign, small }) -> L.Marker. For the pointer only, as the circles
    // on the canvas are: every demo has a list or a field that does the same.
    function marker(at, o) {
        var size = o.kind === "balloon" ? [40, 50] : o.kind === "stop" ? [26, 26] : [22, 22];
        var html = o.kind === "balloon" ? balloon(o.color, o.sign) : o.kind === "stop" ? stop(o.color, o.sign) : "";
        return g.L.marker(at, {
            keyboard: false,
            zIndexOffset: o.kind === "stop" ? 0 : 1000,
            icon: g.L.divIcon({
                className: "map-pin map-pin-" + o.kind + (o.small ? " is-small" : ""),
                html: html,
                iconSize: size,
                iconAnchor: o.kind === "balloon" ? [20, 46] : [size[0] / 2, size[1] / 2],
                tooltipAnchor: o.kind === "balloon" ? [0, -44] : [0, -12]
            })
        });
    }

    // The balloon as an ArcGIS symbol.
    function picture(color, sign) {
        return {
            type: "picture-marker",
            // ArcGIS reads a base64 address itself; any other it would fetch, which the Content Security Policy does not allow.
            url: "data:image/svg+xml;base64," + btoa(balloon(color, sign)),
            width: "40px", height: "50px", yoffset: "21px"
        };
    }

    g.PortfolioPins = { marker: marker, picture: picture };
}(window));
