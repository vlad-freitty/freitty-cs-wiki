"""Design system normaliser (skill: landing-page-design, part B).

Snaps CSS values to the system's scales so no off-scale value reaches the page:
  * font-size -> Tailwind type scale, closest step below (12px floor), with the step's paired line-height
  * padding / margin / gap -> spacing tokens 0 2 4 8 12 16 24 32 40 48 64 80 96
  * border-radius -> Tailwind radii 2 4 6 8 12 16 24 and 9999
  * transitions / animations -> base curve cubic-bezier(.22,1,.36,1), never shorter than 200ms
  * background gradients -> the first colour, flat; italics -> normal; weights 800/900 -> 700
  * old fonts (Onest, IBM Plex Mono, Syne, DM Sans, Space Mono) -> var(--font) / var(--mono)
Used by build.py on the vendored old-wiki and Restack styles, and once on site/template.html.
"""
import re

STEPS = [12, 14, 16, 18, 20, 24, 30, 36, 48, 60, 72, 96, 128]
LH = {12: 16, 14: 20, 16: 24, 18: 28, 20: 28, 24: 32, 30: 36, 36: 40}
SPACE = [0, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96]
RADII = [0, 2, 4, 6, 8, 12, 16, 24]
EASE = "cubic-bezier(.22,1,.36,1)"


def snap_font(px):
    below = [s for s in STEPS if s <= px + 1e-6]
    return below[-1] if below else STEPS[0]


def line_height(step):
    return f"{LH[step]}px" if step in LH else "1"


def _num(v):
    return int(v) if float(v).is_integer() else float(v)


def snap_space(px):
    sign = -1 if px < 0 else 1
    v = abs(px)
    best = min(SPACE, key=lambda s: (abs(s - v), -s))  # ties go up
    return sign * best


def snap_radius(px):
    if px >= 40:
        return 9999
    return min(RADII, key=lambda s: (abs(s - px), -s))


def _px_sub(value, fn):
    return re.sub(r"(-?\d*\.?\d+)px", lambda m: f"{_num(fn(float(m.group(1))))}px", value)


def _rem_to_px(value):
    return re.sub(r"(-?\d*\.?\d+)rem", lambda m: f"{_num(float(m.group(1)) * 16)}px", value)


FONT_MAP = [
    (re.compile(r"font-family:\s*(['\"]?)(Onest|Syne|DM Sans|Inter|Roboto)\1[^;}]*", re.I), "font-family:var(--font)"),
    (re.compile(r"font-family:\s*(['\"]?)(IBM Plex Mono|Space Mono)\1[^;}]*", re.I), "font-family:var(--mono)"),
]


def _decl(prop, val):
    p = prop.strip().lower()
    v = val
    if p == "font-size":
        v2 = _rem_to_px(v)
        m = re.fullmatch(r"\s*(\d*\.?\d+)px\s*(!important)?\s*", v2)
        if m:
            step = snap_font(float(m.group(1)))
            return f"{step}px{(' ' + m.group(2)) if m.group(2) else ''}", step
        return v, None
    if p in ("padding", "padding-top", "padding-bottom", "padding-left", "padding-right", "padding-block", "padding-inline",
             "margin", "margin-top", "margin-bottom", "margin-left", "margin-right", "margin-block", "margin-inline",
             "gap", "row-gap", "column-gap", "grid-gap"):
        return _px_sub(_rem_to_px(v), snap_space), None
    if p.startswith("border") and "radius" in p:
        if "%" in v:
            return v, None
        return _px_sub(_rem_to_px(v), snap_radius), None
    if p in ("transition", "animation") or p.endswith("transition-timing-function") or p.endswith("animation-timing-function"):
        v = re.sub(r"\b(ease-in-out|ease-in|ease-out|ease|linear)\b", EASE, v)
        def dur(m):
            n = float(m.group(1)); unit = m.group(2)
            ms = n * 1000 if unit == "s" else n
            if ms < 200:
                ms = 300
            return f"{_num(round(ms / 1000, 3))}s"
        v = re.sub(r"(\d*\.?\d+)(ms|s)\b", dur, v)
        if p == "transition" and EASE not in v and "var(--ease)" not in v and v.strip() not in ("none", "none!important"):
            v = ",".join(part.strip() + " " + EASE if part.strip() and "cubic-bezier" not in part else part for part in v.split(","))
        return v, None
    if p in ("background", "background-image") and "gradient(" in v and "-webkit-background-clip" not in v:
        m = re.search(r"gradient\(\s*(?:-?\d+deg\s*,|to [a-z ]+,)?\s*(var\([^)]*\)|#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)|color-mix\((?:[^()]|\([^)]*\))*\)|[a-z]+)", v)
        return (m.group(1) if m else "transparent"), None
    if p == "font-style" and "italic" in v:
        return "normal", None
    if p == "font-weight" and re.fullmatch(r"\s*(800|900|bolder)\s*(!important)?\s*", v):
        return "700", None
    return v, None


def norm_block(body, set_lh=True):
    """Normalise one declaration list (inside braces or a style attribute)."""
    for rx, rep in FONT_MAP:
        body = rx.sub(rep, body)
    parts = re.split(r";(?![^(]*\))", body)
    out, step = [], None
    for d in parts:
        if ":" not in d:
            out.append(d); continue
        prop, val = d.split(":", 1)
        nv, st = _decl(prop, val)
        if st:
            step = st
        out.append(f"{prop}:{nv}")
    res = ";".join(out)
    if step and set_lh:
        lh = line_height(step)
        if re.search(r"(^|;)\s*line-height\s*:", res):
            res = re.sub(r"((?:^|;)\s*line-height\s*:)[^;]*", lambda m: m.group(1) + lh, res)
        else:
            res = res.rstrip(";") + f";line-height:{lh}"
    return res


def full_borders(body):
    """B4: a card never has a border on one side only. A side stripe on a padded or filled box becomes a 1px border all round."""
    if not re.search(r"(^|;)\s*border-(left|right|top|bottom)(-color|-width)?\s*:", body):
        return body
    boxy = re.search(r"(^|;)\s*(background|padding)", body)
    side = re.search(r"(?:^|;)\s*border-(?:left|right)\s*:\s*(\d*\.?\d+)px\s+(?:solid|dashed)\s+([^;]+)", body)
    if side and boxy and float(side.group(1)) >= 2:
        color = side.group(2).strip()
        body = re.sub(r"((?:^|;)\s*)border-(?:left|right)\s*:[^;]*", lambda m: f"{m.group(1)}border:1px solid color-mix(in srgb,{color} 40%,transparent)", body, count=1)
        body = re.sub(r"(border-radius\s*:\s*)0(?:px)?\s+(\d+px)\s+\2\s+0(?:px)?", r"\1\2", body)
        body = re.sub(r"(border-radius\s*:\s*)(\d+px)\s+0(?:px)?\s+0(?:px)?\s+\2", r"\1\2", body)
    body = re.sub(r"((?:^|;)\s*)border-(?:left|right)-color\s*:", r"\1border-color:", body)
    return body


def norm_css(css, cards=False):
    # skip @font-face / keyframe percentages untouched except their declarations
    return re.sub(r"\{([^{}]*)\}", lambda m: "{" + norm_block(full_borders(m.group(1)) if cards else m.group(1)) + "}", css)


def norm_inline(src):
    """style="…" and style='…' attributes inside HTML or JS template strings."""
    def fix(m):
        q, body = m.group(1), m.group(2)
        if "${" in body and re.search(r"\$\{[^}]*(?:px|font)", body):
            pass
        return f"style={q}{norm_block(body, set_lh=False)}{q}"
    return re.sub(r"style=([\"'])((?:(?!\1).){1,600}?)\1", fix, src)
