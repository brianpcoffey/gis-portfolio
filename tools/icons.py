#!/usr/bin/env python3
"""Writes Portfolio.Web/wwwroot/css/icons.css: the part of Font Awesome this site uses.

    python3 tools/icons.py

The full stylesheet is 74 KB and holds the browser up on every page; the site uses two dozen of its two thousand
icons. Run this after a page or a script uses a new icon (IconStylesheetTests fails until then). It needs only Python.
"""
import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "Portfolio.Web"
FULL = WEB / "wwwroot/lib/fontawesome/css/all.min.css"
NAME = re.compile(r"(?<![\w-])fa-[a-z0-9-]+")

sources = [*(WEB / "Pages").rglob("*.cshtml"), *(WEB / "wwwroot/js").rglob("*.js")]
used = {name for file in sources for name in NAME.findall(file.read_text("utf-8"))} | {"fa-solid", "fa-regular"}
css = FULL.read_text("utf-8")
version = re.search(r"Font Awesome Free ([\d.]+)", css)[1]


def rules(text):
    """The top-level rules: (what stands before the brace, what stands in it)."""
    at = 0
    while (start := text.find("{", at)) != -1:
        depth, end = 1, start + 1
        while depth:
            depth += {"{": 1, "}": -1}.get(text[end], 0)
            end += 1
        yield text[at:start].strip(), text[start + 1:end - 1]
        at = end


def wanted(selector):
    names = re.findall(r"\.(fa[a-z0-9-]*)", selector)
    return bool(names) and all(name in used or name == "fa" for name in names)


found, animations = [], set()
for before, inside in rules(re.sub(r"/\*.*?\*/", "", css, flags=re.S)):
    if before == "@font-face":
        family = re.search(r'font-family:"([^"]+)"', inside)[1]
        weight = (re.search(r"font-weight:(\d+)", inside) or ["", ""])[1]
        if family == "Font Awesome 6 Free" and weight in ("400", "900"):
            font = re.search(r"webfonts/([\w-]+\.woff2)", inside)[1]
            found.append(f'@font-face{{font-family:"{family}";font-style:normal;font-weight:{weight};font-display:block;'
                         f'src:url(../lib/fontawesome/webfonts/{font}?v={version}) format("woff2")}}')
    elif before.startswith(":host,:root") or before.startswith(":root"):
        if "Brands" not in inside:
            found.append(f"{before}{{{inside}}}")
    elif before.startswith("@media"):
        for selectors, change in rules(inside):
            if keep := [selector for selector in selectors.split(",") if wanted(selector)]:
                found.append(f"{before}{{{','.join(keep)}{{{change}}}}}")
    elif before.startswith("@"):
        continue
    else:
        keep = [selector for selector in before.split(",") if wanted(selector)]
        if keep:
            found.append(f"{','.join(keep)}{{{inside}}}")
            animations |= set(re.findall(r"animation-name:([\w-]+)", inside))
for before, inside in rules(re.sub(r"/\*.*?\*/", "", css, flags=re.S)):
    if before.startswith("@keyframes") and before.split()[-1] in animations:
        found.append(f"{before}{{{inside}}}")

text = "\n".join(found)
missing = sorted(name for name in used if f".{name}" not in text)
if missing:
    raise SystemExit(f"Font Awesome {version} doesn't know: {', '.join(missing)}")
target = WEB / "wwwroot/css/icons.css"
target.write_text(f"""/*!
 * The icons this site uses from Font Awesome Free {version} by @fontawesome - https://fontawesome.com
 * License - https://fontawesome.com/license/free (Icons: CC BY 4.0, Fonts: SIL OFL 1.1, Code: MIT License)
 * Copyright 2024 Fonticons, Inc.
 * Written by tools/icons.py. Don't change it by hand.
 */
{text}
""", "utf-8")
print(f"{len(used)} names, {target.stat().st_size / 1024:.1f} KB instead of {FULL.stat().st_size / 1024:.1f} KB")
