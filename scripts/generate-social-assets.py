#!/usr/bin/env python3
"""
Generate branded Open Graph social share images, multi-size favicon.ico,
and the Bubbly Chinese social media brand kit using headless Chrome + Pillow.

Run from the repository root:
    python3 scripts/generate-social-assets.py
"""

from __future__ import annotations

import base64
import html
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Iterable
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
WEB_PUBLIC_DIR = REPO_ROOT / "apps" / "web" / "public"
WEB_IMAGES_DIR = WEB_PUBLIC_DIR / "images"
SOCIAL_KIT_DIR = REPO_ROOT / "assets" / "social"

FONTS_FRAUNCES_DIR = (
    REPO_ROOT / "apps" / "web" / "node_modules" / "@fontsource-variable" / "fraunces" / "files"
)
FONTS_JAKARTA_DIR = (
    REPO_ROOT
    / "apps"
    / "web"
    / "node_modules"
    / "@fontsource-variable"
    / "plus-jakarta-sans"
    / "files"
)
SPRITE_PATH = REPO_ROOT / "packages" / "ui" / "src" / "assets" / "boba-mascot-sprite.svg"

CHROME_BINARY = os.environ.get("CHROME_BIN", "/usr/bin/google-chrome")


def file_to_data_uri(path: Path, mime_type: str) -> str:
    data = path.read_bytes()
    encoded = base64.b64encode(data).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def load_boba_symbols(sprite_path: Path) -> dict[str, str]:
    content = sprite_path.read_text(encoding="utf-8")
    symbols: dict[str, str] = {}
    for match in re.finditer(
        r'<symbol\s+id="(boba-[a-z]+)"\s+viewBox="([^"]+)">(.*?)</symbol>',
        content,
        flags=re.DOTALL,
    ):
        symbol_id, view_box, inner = match.groups()
        symbols[symbol_id] = (
            f'<svg viewBox="{view_box}" fill="none" xmlns="http://www.w3.org/2000/svg" '
            f'aria-hidden="true">{inner.strip()}</svg>'
        )
    expected = {"boba-waving", "boba-curious", "boba-happy", "boba-studying"}
    missing = expected - set(symbols)
    if missing:
        raise RuntimeError(f"Missing Boba mascot symbols in {sprite_path}: {sorted(missing)}")
    return symbols


class AssetContext:
    def __init__(self) -> None:
        self.fraunces_latin = file_to_data_uri(
            FONTS_FRAUNCES_DIR / "fraunces-latin-wght-normal.woff2",
            "font/woff2",
        )
        self.fraunces_latin_ext = file_to_data_uri(
            FONTS_FRAUNCES_DIR / "fraunces-latin-ext-wght-normal.woff2",
            "font/woff2",
        )
        self.jakarta_latin = file_to_data_uri(
            FONTS_JAKARTA_DIR / "plus-jakarta-sans-latin-wght-normal.woff2",
            "font/woff2",
        )
        self.jakarta_latin_ext = file_to_data_uri(
            FONTS_JAKARTA_DIR / "plus-jakarta-sans-latin-ext-wght-normal.woff2",
            "font/woff2",
        )
        self.taipei_tea_uri = file_to_data_uri(
            WEB_IMAGES_DIR / "taipei-tea-story.jpg",
            "image/jpeg",
        )
        self.ines_portrait_uri = file_to_data_uri(
            WEB_IMAGES_DIR / "ines-portrait.jpg",
            "image/jpeg",
        )
        self.boba = load_boba_symbols(SPRITE_PATH)


def build_base_css(ctx: AssetContext, width: int, height: int) -> str:
    return f"""
@font-face {{
  font-family: "Fraunces Variable";
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url("{ctx.fraunces_latin_ext}") format("woff2-variations");
  unicode-range:
    U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329,
    U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F,
    U+A720-A7FF;
}}

@font-face {{
  font-family: "Fraunces Variable";
  font-style: normal;
  font-weight: 100 900;
  font-display: block;
  src: url("{ctx.fraunces_latin}") format("woff2-variations");
  unicode-range:
    U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}}

@font-face {{
  font-family: "Plus Jakarta Sans Variable";
  font-style: normal;
  font-weight: 200 800;
  font-display: block;
  src: url("{ctx.jakarta_latin_ext}") format("woff2-variations");
  unicode-range:
    U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329,
    U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F,
    U+A720-A7FF;
}}

@font-face {{
  font-family: "Plus Jakarta Sans Variable";
  font-style: normal;
  font-weight: 200 800;
  font-display: block;
  src: url("{ctx.jakarta_latin}") format("woff2-variations");
  unicode-range:
    U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
    U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}}

:root {{
  --color-cream: #FAF6EE;
  --color-cream-muted: #F3EBDC;
  --color-surface: #FFFDF9;
  --color-surface-tint: #F8F2E7;
  --color-border: #E8DEC9;
  --color-border-strong: #D4C3A6;
  --color-ink: #3A2618;
  --color-ink-secondary: #6B5442;
  --color-ink-muted: #6D5746;
  --color-caramel: #A9753E;
  --color-caramel-dark: #8C5E2E;
  --color-caramel-ink: #734C24;
  --color-caramel-soft: #F4E6D3;
  --color-coral: #E0483E;
  --color-coral-dark: #C7372E;
  --color-coral-ink: #A62820;
  --color-coral-soft: #FDECEB;
  --color-success: #2F6B47;
  --color-success-soft: #EAF5EE;

  --font-serif: "Fraunces Variable", Georgia, serif;
  --font-sans: "Plus Jakarta Sans Variable", system-ui, -apple-system, sans-serif;
  --font-cjk: "Noto Sans CJK TC", "Noto Sans TC", sans-serif;
}}

*, *::before, *::after {{
  box-sizing: border-box;
}}

html, body {{
  margin: 0;
  padding: 0;
  width: {width}px;
  height: {height}px;
  overflow: hidden;
  background-color: var(--color-cream);
  color: var(--color-ink);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}}

.cjk {{
  font-family: var(--font-cjk);
}}

.serif {{
  font-family: var(--font-serif);
}}

.og-canvas {{
  position: relative;
  width: {width}px;
  height: {height}px;
  padding: 42px 56px 40px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background:
    radial-gradient(circle at 92% 10%, rgba(224, 72, 62, 0.10) 0%, transparent 42%),
    radial-gradient(circle at 8% 92%, rgba(169, 117, 62, 0.13) 0%, transparent 48%),
    linear-gradient(155deg, #FAF6EE 0%, #F4ECE0 100%);
}}

.og-canvas::after {{
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 6px;
  background: linear-gradient(90deg, var(--color-caramel) 0%, var(--color-coral) 55%, var(--color-caramel) 100%);
}}

.og-topbar {{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}}

.brand-lockup {{
  display: inline-flex;
  align-items: center;
  gap: 12px;
}}

.brand-avatar {{
  width: 44px;
  height: 44px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border-strong);
  box-shadow: 0 2px 6px rgba(58, 38, 24, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
}}

.brand-avatar svg {{
  width: 34px;
  height: 34px;
}}

.brand-name {{
  font-family: var(--font-serif);
  font-size: 25px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--color-ink);
}}

.domain-pill {{
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 1px 3px rgba(58, 38, 24, 0.06);
  font-size: 14px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}}

.domain-dot {{
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  background: var(--color-coral);
  flex-shrink: 0;
}}

.og-main {{
  display: grid;
  align-items: center;
  gap: 38px;
  flex: 1;
  padding-top: 14px;
  padding-bottom: 6px;
}}

.eyebrow {{
  margin: 0 0 12px;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}}

.headline {{
  margin: 0 0 14px;
  font-family: var(--font-serif);
  font-size: 46px;
  font-weight: 600;
  line-height: 1.09;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}}

.subtitle {{
  margin: 0 0 24px;
  font-size: 19px;
  font-weight: 400;
  line-height: 1.48;
  color: var(--color-ink-secondary);
}}

.chips-row {{
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}}

.chip-cta {{
  display: inline-flex;
  align-items: center;
  padding: 11px 20px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 15px;
  font-weight: 700;
  box-shadow: 0 6px 16px -6px rgba(199, 55, 46, 0.5);
}}

.chip-outline {{
  display: inline-flex;
  align-items: center;
  padding: 10px 16px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border-strong);
  color: var(--color-ink);
  font-size: 14px;
  font-weight: 600;
}}

.chip-soft {{
  display: inline-flex;
  align-items: center;
  padding: 9px 15px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  border: 1px solid #E4CAA6;
  color: var(--color-caramel-ink);
  font-size: 14px;
  font-weight: 700;
}}

.card-shell {{
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  border-radius: 22px;
  box-shadow:
    0 2px 6px rgba(58, 38, 24, 0.05),
    0 18px 40px -16px rgba(58, 38, 24, 0.16);
}}
"""


def wrap_html(css: str, body: str) -> str:
    return (
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8" />\n'
        f"  <style>{css}</style>\n"
        "</head>\n"
        f"<body>\n{body}\n</body>\n"
        "</html>\n"
    )


def render_og_shell(
    ctx: AssetContext,
    *,
    mascot_key: str,
    domain_suffix: str,
    grid_columns: str,
    extra_css: str,
    left_html: str,
    right_html: str,
) -> str:
    base_css = build_base_css(ctx, 1200, 630)
    full_css = (
        base_css
        + f"\n.og-main {{ grid-template-columns: {grid_columns}; }}\n"
        + extra_css
    )
    body = f"""
<div class="og-canvas">
  <header class="og-topbar">
    <div class="brand-lockup">
      <div class="brand-avatar">{ctx.boba[mascot_key]}</div>
      <span class="brand-name">Bubbly Chinese</span>
    </div>
    <div class="domain-pill">
      <span class="domain-dot"></span>
      <span>bubblychinese.academy{html.escape(domain_suffix)}</span>
    </div>
  </header>

  <main class="og-main">
    <section class="og-left">{left_html}</section>
    <section class="og-right">{right_html}</section>
  </main>
</div>
"""
    return wrap_html(full_css, body)


def template_og_cover(ctx: AssetContext) -> str:
    extra_css = """
.home-card {
  padding: 14px;
}

.home-card__art {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: var(--color-cream-muted);
}

.home-card__art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
  display: block;
}

.home-card__strip {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--color-surface-tint);
  border: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.phrase-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.phrase-muted {
  font-size: 21px;
  font-weight: 500;
  color: var(--color-ink-secondary);
}

.phrase-token {
  padding: 3px 10px;
  border-radius: 8px;
  background: var(--color-coral-soft);
  border: 1.5px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 21px;
  font-weight: 700;
}

.phrase-meta {
  text-align: right;
}

.phrase-pinyin {
  font-size: 15px;
  font-weight: 700;
  color: var(--color-ink);
  line-height: 1.25;
}

.phrase-meaning {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-ink-secondary);
}
"""
    left_html = """
<p class="eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
<h1 class="headline">Learn real-life Chinese, fun and fast with Ines.</h1>
<p class="subtitle">Warm 1-on-1 Zoom lessons paired with our calm, story-driven reading app.</p>
<div class="chips-row">
  <span class="chip-cta">Free 30-Min Call</span>
  <span class="chip-outline">Traditional &amp; Simplified</span>
</div>
"""
    right_html = f"""
<div class="card-shell home-card">
  <div class="home-card__art">
    <img src="{ctx.taipei_tea_uri}" alt="Taipei tea street illustration" />
  </div>
  <div class="home-card__strip">
    <div class="phrase-line cjk">
      <span class="phrase-muted">今天喝</span>
      <span class="phrase-token">珍珠奶茶</span>
    </div>
    <div class="phrase-meta">
      <div class="phrase-pinyin">zhēnzhū nǎichá</div>
      <div class="phrase-meaning">bubble tea · tap to learn</div>
    </div>
  </div>
</div>
"""
    return render_og_shell(
        ctx,
        mascot_key="boba-waving",
        domain_suffix="",
        grid_columns="1.13fr 0.97fr",
        extra_css=extra_css,
        left_html=left_html,
        right_html=right_html,
    )


def template_og_courses(ctx: AssetContext) -> str:
    extra_css = """
.courses-card {
  padding: 18px 20px;
}

.courses-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.courses-card__label {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-ink-muted);
}

.courses-card__mascot {
  width: 40px;
  height: 40px;
}

.courses-card__mascot svg {
  width: 40px;
  height: 40px;
}

.courses-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.course-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 13px;
  background: var(--color-cream);
  border: 1px solid var(--color-border);
}

.course-row__title {
  font-family: var(--font-serif);
  font-size: 17px;
  font-weight: 600;
  color: var(--color-ink);
  line-height: 1.2;
}

.course-row__sub {
  font-size: 13px;
  color: var(--color-ink-secondary);
  margin-top: 2px;
}

.course-badge {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 9999px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.course-badge--general {
  background: var(--color-coral-soft);
  color: var(--color-coral-ink);
  border: 1px solid #F3C4C0;
}

.course-badge--custom {
  background: var(--color-caramel-soft);
  color: var(--color-caramel-ink);
  border: 1px solid #E4CAA6;
}
"""
    courses = [
        ("Survival Chinese", "Trip-ready Mandarin for Taiwan", "General", "general"),
        ("General Mandarin", "Structured 0-to-100 fluency", "General", "general"),
        ("Decode Hanzi", "78 radicals & 500 essential characters", "General", "general"),
        ("Business Chinese", "Negotiate, pitch & lead in Mandarin", "Customized", "custom"),
        ("Topical Chinese", "Deep chats on topics you love", "Customized", "custom"),
    ]
    rows_html = "\n".join(
        f"""
    <div class="course-row">
      <div>
        <div class="course-row__title">{html.escape(title)}</div>
        <div class="course-row__sub">{html.escape(sub)}</div>
      </div>
      <span class="course-badge course-badge--{tone}">{html.escape(badge)}</span>
    </div>"""
        for title, sub, badge, tone in courses
    )
    left_html = """
<p class="eyebrow">5 Tailored Tracks · 1-on-1 on Zoom</p>
<h1 class="headline">Mandarin courses built for real life.</h1>
<p class="subtitle">Structured foundations or customized coaching — from travel to business.</p>
<div class="chips-row">
  <span class="chip-soft">Beginner to Advanced</span>
  <span class="chip-outline">Traditional &amp; Simplified</span>
</div>
"""
    right_html = f"""
<div class="card-shell courses-card">
  <div class="courses-card__head">
    <span class="courses-card__label">Curriculum Overview</span>
    <div class="courses-card__mascot">{ctx.boba["boba-studying"]}</div>
  </div>
  <div class="courses-list">
    {rows_html}
  </div>
</div>
"""
    return render_og_shell(
        ctx,
        mascot_key="boba-studying",
        domain_suffix="/courses",
        grid_columns="1.05fr 0.95fr",
        extra_css=extra_css,
        left_html=left_html,
        right_html=right_html,
    )


def template_og_about(ctx: AssetContext) -> str:
    extra_css = """
.about-headline {
  font-size: 44px;
}

.about-frame {
  position: relative;
  width: 396px;
  margin-left: auto;
  padding: 12px;
  border-radius: 26px;
}

.about-photo-wrap {
  width: 100%;
  height: 410px;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: var(--color-cream-muted);
}

.about-photo-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 12%;
  display: block;
}

.about-float-badge {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: 24px;
  padding: 11px 14px;
  border-radius: 14px;
  background: rgba(255, 253, 249, 0.96);
  border: 1px solid var(--color-border-strong);
  box-shadow: 0 8px 20px -8px rgba(58, 38, 24, 0.22);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.about-float-badge__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-ink);
  display: flex;
  align-items: center;
  gap: 8px;
}

.about-float-badge__cjk {
  padding: 2px 8px;
  border-radius: 7px;
  background: var(--color-coral-soft);
  color: var(--color-coral-ink);
  font-size: 14px;
  font-weight: 700;
}

.about-float-badge__sub {
  font-size: 12.5px;
  color: var(--color-ink-secondary);
  margin-top: 2px;
}

.about-float-badge svg {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
}
"""
    left_html = """
<p class="eyebrow">Meet Your Tutor · From Taiwan</p>
<h1 class="headline about-headline">Hi, I’m Ines — your Mandarin tutor, coach &amp; friend.</h1>
<p class="subtitle">4+ years helping entrepreneurs, travelers &amp; learners from 15+ countries speak naturally.</p>
<div class="chips-row">
  <span class="chip-soft">4+ Years Teaching</span>
  <span class="chip-outline">15+ Countries</span>
  <span class="chip-outline">Taiwanese Mandarin</span>
</div>
"""
    right_html = f"""
<div class="card-shell about-frame">
  <div class="about-photo-wrap">
    <img src="{ctx.ines_portrait_uri}" alt="Ines portrait" />
  </div>
  <div class="about-float-badge">
    <div>
      <div class="about-float-badge__title">
        <span class="about-float-badge__cjk cjk">台灣</span>
        <span>Born &amp; raised in Taiwan</span>
      </div>
      <div class="about-float-badge__sub">Natural phrases beyond stiff textbooks</div>
    </div>
    {ctx.boba["boba-waving"]}
  </div>
</div>
"""
    return render_og_shell(
        ctx,
        mascot_key="boba-waving",
        domain_suffix="/about",
        grid_columns="1.22fr 0.78fr",
        extra_css=extra_css,
        left_html=left_html,
        right_html=right_html,
    )


def template_og_pricing(ctx: AssetContext) -> str:
    extra_css = """
.pricing-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pricing-top-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.tier-mini {
  padding: 16px 18px;
  border-radius: 18px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  box-shadow: 0 6px 18px -10px rgba(58, 38, 24, 0.12);
}

.tier-tag {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  margin-bottom: 8px;
}

.tier-tag--free {
  background: var(--color-success-soft);
  color: var(--color-success);
}

.tier-tag--trial {
  background: var(--color-cream-muted);
  color: var(--color-ink-secondary);
}

.tier-name {
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 600;
  color: var(--color-ink);
  margin-bottom: 4px;
}

.tier-price-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.tier-price {
  font-family: var(--font-serif);
  font-size: 32px;
  font-weight: 700;
  color: var(--color-ink);
  line-height: 1;
}

.tier-unit {
  font-size: 13px;
  color: var(--color-ink-secondary);
  font-weight: 500;
}

.tier-featured {
  padding: 18px 20px;
  border-radius: 20px;
  background: linear-gradient(135deg, #FFFDF9 0%, #FAF0E2 100%);
  border: 2px solid var(--color-caramel);
  box-shadow: 0 12px 28px -12px rgba(169, 117, 62, 0.34);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.tier-featured__badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 9999px;
  background: var(--color-caramel);
  color: var(--color-surface);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin-bottom: 6px;
}

.tier-featured__title {
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  color: var(--color-ink);
}

.tier-featured__sub {
  font-size: 13.5px;
  color: var(--color-ink-secondary);
  margin-top: 3px;
}

.tier-featured__right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.tier-featured__price {
  text-align: right;
}

.tier-featured__num {
  font-family: var(--font-serif);
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
  color: var(--color-ink);
}

.tier-featured__per {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--color-caramel-dark);
}

.tier-featured__mascot svg {
  width: 56px;
  height: 56px;
}

.tier-bar {
  padding: 13px 18px;
  border-radius: 16px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.tier-bar__left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.tier-bar__name {
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 600;
  color: var(--color-ink);
}

.tier-bar__pill {
  padding: 3px 9px;
  border-radius: 9999px;
  background: var(--color-coral-soft);
  color: var(--color-coral-ink);
  font-size: 11.5px;
  font-weight: 700;
}

.tier-bar__sub {
  font-size: 13px;
  color: var(--color-ink-secondary);
}

.tier-bar__price {
  font-family: var(--font-serif);
  font-size: 22px;
  font-weight: 700;
  color: var(--color-ink);
  white-space: nowrap;
}
"""
    left_html = """
<p class="eyebrow">Transparent Pricing · No Subscriptions</p>
<h1 class="headline">Simple packages built for steady progress.</h1>
<p class="subtitle">Start with a free 30-min call or $20 trial — then save with flexible lesson packs.</p>
<div class="chips-row">
  <span class="chip-outline">PayPal · Wise · Taiwan Bank Transfer</span>
</div>
"""
    right_html = f"""
<div class="pricing-stack">
  <div class="pricing-top-row">
    <div class="tier-mini">
      <span class="tier-tag tier-tag--free">Free</span>
      <div class="tier-name">Consultation</div>
      <div class="tier-price-row">
        <span class="tier-price">$0</span>
        <span class="tier-unit">/ 30 mins</span>
      </div>
    </div>
    <div class="tier-mini">
      <span class="tier-tag tier-tag--trial">First Lesson</span>
      <div class="tier-name">Trial Class</div>
      <div class="tier-price-row">
        <span class="tier-price">$20</span>
        <span class="tier-unit">/ 50 mins</span>
      </div>
    </div>
  </div>

  <div class="tier-featured">
    <div>
      <span class="tier-featured__badge">Most Popular</span>
      <div class="tier-featured__title">10 Classes Pack</div>
      <div class="tier-featured__sub">10 × 50-min 1-on-1 lessons · $350 total</div>
    </div>
    <div class="tier-featured__right">
      <div class="tier-featured__price">
        <div class="tier-featured__num">$35</div>
        <div class="tier-featured__per">per class</div>
      </div>
      <div class="tier-featured__mascot">{ctx.boba["boba-happy"]}</div>
    </div>
  </div>

  <div class="tier-bar">
    <div class="tier-bar__left">
      <span class="tier-bar__name">24 Classes</span>
      <span class="tier-bar__pill">Best Value</span>
      <span class="tier-bar__sub">16-week validity</span>
    </div>
    <span class="tier-bar__price">$30 / class</span>
  </div>
</div>
"""
    return render_og_shell(
        ctx,
        mascot_key="boba-happy",
        domain_suffix="/pricing",
        grid_columns="1.0fr 1.0fr",
        extra_css=extra_css,
        left_html=left_html,
        right_html=right_html,
    )


def template_og_book(ctx: AssetContext) -> str:
    extra_css = """
.book-card {
  padding: 22px 24px;
}

.book-card__head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--color-border);
}

.book-card__avatar {
  width: 64px;
  height: 64px;
  border-radius: 9999px;
  overflow: hidden;
  border: 2px solid var(--color-border-strong);
  flex-shrink: 0;
}

.book-card__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 14%;
  display: block;
}

.book-card__title {
  font-family: var(--font-serif);
  font-size: 21px;
  font-weight: 600;
  color: var(--color-ink);
  line-height: 1.2;
}

.book-card__role {
  font-size: 13.5px;
  color: var(--color-ink-secondary);
  margin-top: 3px;
}

.book-steps {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 18px 0 20px;
}

.book-step {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--color-cream);
  border: 1px solid var(--color-border);
}

.book-step__num {
  padding: 4px 10px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  color: var(--color-caramel-ink);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}

.book-step__text {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--color-ink);
}

.book-cta-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 13px 20px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 15.5px;
  font-weight: 700;
  box-shadow: 0 8px 18px -6px rgba(199, 55, 46, 0.48);
}
"""
    left_html = """
<p class="eyebrow">Start Your Mandarin Journey</p>
<h1 class="headline">Book your free 30-minute consultation.</h1>
<p class="subtitle">Meet Ines on Zoom, share your goals, and get a tailored learning roadmap.</p>
<div class="chips-row">
  <span class="chip-soft">Reply within 24h</span>
  <span class="chip-outline">1-on-1 on Zoom</span>
  <span class="chip-outline">Zero Pressure</span>
</div>
"""
    right_html = f"""
<div class="card-shell book-card">
  <div class="book-card__head">
    <div class="book-card__avatar">
      <img src="{ctx.ines_portrait_uri}" alt="Ines" />
    </div>
    <div>
      <div class="book-card__title">1-on-1 Zoom Chat with Ines</div>
      <div class="book-card__role">Mandarin Coach from Taiwan · Free 30-Min Intro</div>
    </div>
  </div>

  <div class="book-steps">
    <div class="book-step">
      <span class="book-step__num">01</span>
      <span class="book-step__text">Pick a time on Calendly or send an inquiry</span>
    </div>
    <div class="book-step">
      <span class="book-step__num">02</span>
      <span class="book-step__text">30-minute relaxed Zoom intro &amp; level chat</span>
    </div>
    <div class="book-step">
      <span class="book-step__num">03</span>
      <span class="book-step__text">Walk away with your custom study roadmap</span>
    </div>
  </div>

  <div class="book-cta-btn">Schedule Your Free Call →</div>
</div>
"""
    return render_og_shell(
        ctx,
        mascot_key="boba-waving",
        domain_suffix="/book",
        grid_columns="1.08fr 0.92fr",
        extra_css=extra_css,
        left_html=left_html,
        right_html=right_html,
    )


def template_profile_avatar_boba(ctx: AssetContext) -> str:
    css = build_base_css(ctx, 1080, 1080) + """
.avatar-stage {
  width: 1080px;
  height: 1080px;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at 50% 42%, #FFFDF9 0%, #FAF6EE 54%, #EFE3D0 100%);
}

.avatar-medallion {
  width: 860px;
  height: 860px;
  border-radius: 9999px;
  background: #FFFDF9;
  border: 14px solid #E5D4BA;
  box-shadow:
    inset 0 0 0 6px #FAF6EE,
    0 24px 60px -20px rgba(58, 38, 24, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  padding-top: 10px;
}

.avatar-medallion svg {
  width: 630px;
  height: 708px;
}
"""
    body = f"""
<div class="avatar-stage">
  <div class="avatar-medallion">
    {ctx.boba["boba-waving"]}
  </div>
</div>
"""
    return wrap_html(css, body)


def template_profile_avatar_ines(ctx: AssetContext) -> str:
    css = build_base_css(ctx, 1080, 1080) + """
.ines-avatar-stage {
  position: relative;
  width: 1080px;
  height: 1080px;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at 30% 20%, rgba(224, 72, 62, 0.10) 0%, transparent 48%),
    radial-gradient(circle at 80% 85%, rgba(169, 117, 62, 0.16) 0%, transparent 52%),
    linear-gradient(155deg, #FAF6EE 0%, #EFE4D2 100%);
}

.ines-circle-frame {
  width: 960px;
  height: 960px;
  border-radius: 9999px;
  padding: 16px;
  background: #FFFDF9;
  border: 10px solid #DECBB0;
  box-shadow: 0 24px 60px -20px rgba(58, 38, 24, 0.26);
}

.ines-photo-mask {
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  overflow: hidden;
  border: 4px solid var(--color-border);
}

.ines-photo-mask img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 12%;
  display: block;
}

.ines-boba-pin {
  position: absolute;
  left: 720px;
  top: 730px;
  width: 186px;
  height: 186px;
  border-radius: 9999px;
  background: #FFFDF9;
  border: 8px solid #DECBB0;
  box-shadow: 0 14px 32px -10px rgba(58, 38, 24, 0.30);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.ines-boba-pin svg {
  width: 132px;
  height: 132px;
}
"""
    body = f"""
<div class="ines-avatar-stage">
  <div class="ines-circle-frame">
    <div class="ines-photo-mask">
      <img src="{ctx.ines_portrait_uri}" alt="Ines portrait" />
    </div>
  </div>
  <div class="ines-boba-pin">
    {ctx.boba["boba-waving"]}
  </div>
</div>
"""
    return wrap_html(css, body)


def template_youtube_banner(ctx: AssetContext) -> str:
    css = build_base_css(ctx, 2560, 1440) + """
.yt-canvas {
  position: relative;
  width: 2560px;
  height: 1440px;
  background:
    radial-gradient(circle at 82% 24%, rgba(224, 72, 62, 0.12) 0%, transparent 40%),
    radial-gradient(circle at 18% 78%, rgba(169, 117, 62, 0.16) 0%, transparent 44%),
    linear-gradient(155deg, #FAF6EE 0%, #F1E6D4 100%);
}

/* Subtle decorative framing spanning TV & desktop zones without interfering with text */
.yt-desktop-band {
  position: absolute;
  left: 0;
  right: 0;
  top: 508px;
  height: 424px;
  background: rgba(255, 253, 249, 0.48);
  border-top: 2px solid rgba(212, 195, 166, 0.65);
  border-bottom: 2px solid rgba(212, 195, 166, 0.65);
}

.yt-watermark-left,
.yt-watermark-right {
  position: absolute;
  top: 545px;
  font-family: var(--font-cjk);
  font-size: 240px;
  font-weight: 700;
  line-height: 1;
  color: rgba(169, 117, 62, 0.08);
  user-select: none;
}

.yt-watermark-left {
  left: 110px;
}

.yt-watermark-right {
  right: 110px;
}

/* Official all-device safe zone: 1546x423 centered at (507..2053, 508.5..931.5) */
.yt-safe-zone {
  position: absolute;
  left: 507px;
  top: 509px;
  width: 1546px;
  height: 422px;
  padding: 28px 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 54px;
}

.yt-mascot-ring {
  width: 274px;
  height: 274px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 6px solid var(--color-border-strong);
  box-shadow: 0 18px 42px -14px rgba(58, 38, 24, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  flex-shrink: 0;
}

.yt-mascot-ring svg {
  width: 210px;
  height: 210px;
}

.yt-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.yt-eyebrow {
  margin: 0 0 10px;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.yt-title {
  margin: 0 0 10px;
  font-family: var(--font-serif);
  font-size: 92px;
  font-weight: 600;
  line-height: 1.02;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.yt-tagline {
  margin: 0 0 24px;
  font-size: 30px;
  font-weight: 500;
  color: var(--color-ink-secondary);
}

.yt-pills {
  display: flex;
  align-items: center;
  gap: 14px;
}

.yt-pill-coral {
  padding: 12px 26px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 22px;
  font-weight: 700;
}

.yt-pill-surface {
  padding: 11px 24px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border-strong);
  color: var(--color-ink);
  font-size: 22px;
  font-weight: 600;
}

.yt-pill-soft {
  padding: 11px 24px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  border: 2px solid #E2C6A0;
  color: var(--color-caramel-ink);
  font-size: 21px;
  font-weight: 700;
}
"""
    body = f"""
<div class="yt-canvas">
  <div class="yt-desktop-band"></div>
  <div class="yt-watermark-left cjk">珍珠</div>
  <div class="yt-watermark-right cjk">奶茶</div>

  <div class="yt-safe-zone">
    <div class="yt-mascot-ring">
      {ctx.boba["boba-waving"]}
    </div>
    <div class="yt-copy">
      <p class="yt-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
      <h1 class="yt-title">Bubbly Chinese</h1>
      <p class="yt-tagline">Learn real-life Chinese, fun and fast with Ines.</p>
      <div class="yt-pills">
        <span class="yt-pill-coral">@bubblychinese</span>
        <span class="yt-pill-surface">bubblychinese.academy</span>
        <span class="yt-pill-soft">Zoom Coaching &amp; App</span>
      </div>
    </div>
  </div>
</div>
"""
    return wrap_html(css, body)


def template_linkedin_banner(ctx: AssetContext) -> str:
    css = build_base_css(ctx, 1584, 396) + """
.li-canvas {
  position: relative;
  width: 1584px;
  height: 396px;
  background:
    radial-gradient(circle at 92% 18%, rgba(224, 72, 62, 0.11) 0%, transparent 38%),
    radial-gradient(circle at 22% 84%, rgba(169, 117, 62, 0.15) 0%, transparent 46%),
    linear-gradient(155deg, #FAF6EE 0%, #F2E7D5 100%);
  display: flex;
  align-items: center;
  padding: 32px 64px 32px 430px;
}

.li-canvas::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 6px;
  background: linear-gradient(90deg, var(--color-caramel) 0%, var(--color-coral) 55%, var(--color-caramel) 100%);
}

.li-content {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 38px;
}

.li-mascot {
  width: 196px;
  height: 196px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 3px solid var(--color-border-strong);
  box-shadow: 0 14px 30px -12px rgba(58, 38, 24, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px;
  flex-shrink: 0;
}

.li-mascot svg {
  width: 154px;
  height: 154px;
}

.li-eyebrow {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.li-title {
  margin: 0 0 6px;
  font-family: var(--font-serif);
  font-size: 56px;
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.li-sub {
  margin: 0 0 18px;
  font-size: 22px;
  font-weight: 500;
  color: var(--color-ink-secondary);
}

.li-pills {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.li-pill-coral {
  padding: 8px 18px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 15px;
  font-weight: 700;
}

.li-pill-outline {
  padding: 7px 16px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border-strong);
  color: var(--color-ink);
  font-size: 15px;
  font-weight: 600;
}
"""
    body = f"""
<div class="li-canvas">
  <div class="li-content">
    <div class="li-mascot">
      {ctx.boba["boba-waving"]}
    </div>
    <div>
      <p class="li-eyebrow">1-on-1 Mandarin Coaching · Entrepreneurs &amp; Professionals</p>
      <h1 class="li-title">Bubbly Chinese</h1>
      <p class="li-sub">Learn real-life Chinese, fun and fast with Ines from Taiwan.</p>
      <div class="li-pills">
        <span class="li-pill-coral">bubblychinese.academy</span>
        <span class="li-pill-outline">Business &amp; Everyday Mandarin</span>
        <span class="li-pill-outline">Traditional &amp; Simplified</span>
      </div>
    </div>
  </div>
</div>
"""
    return wrap_html(css, body)


def template_instagram_post_intro(ctx: AssetContext) -> str:
    css = build_base_css(ctx, 1080, 1080) + """
.ig-post {
  position: relative;
  width: 1080px;
  height: 1080px;
  padding: 54px 56px 50px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background:
    radial-gradient(circle at 90% 10%, rgba(224, 72, 62, 0.11) 0%, transparent 42%),
    radial-gradient(circle at 12% 88%, rgba(169, 117, 62, 0.14) 0%, transparent 48%),
    linear-gradient(155deg, #FAF6EE 0%, #F4ECE0 100%);
}

.ig-post::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 8px;
  background: linear-gradient(90deg, var(--color-caramel) 0%, var(--color-coral) 55%, var(--color-caramel) 100%);
}

.ig-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ig-brand-avatar {
  width: 54px;
  height: 54px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
}

.ig-brand-avatar svg {
  width: 42px;
  height: 42px;
}

.ig-brand-name {
  font-family: var(--font-serif);
  font-size: 31px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.ig-handle-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  font-size: 16px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}

.ig-hero-copy {
  margin-top: 8px;
}

.ig-eyebrow {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.ig-title {
  margin: 0 0 14px;
  font-family: var(--font-serif);
  font-size: 56px;
  font-weight: 600;
  line-height: 1.07;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.ig-sub {
  margin: 0;
  font-size: 22px;
  line-height: 1.45;
  color: var(--color-ink-secondary);
}

.ig-feature-card {
  padding: 18px;
  border-radius: 26px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  box-shadow: 0 22px 44px -18px rgba(58, 38, 24, 0.18);
  display: grid;
  grid-template-columns: 560px 1fr;
  gap: 20px;
  align-items: center;
}

.ig-art-wrap {
  width: 560px;
  height: 420px;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--color-border);
}

.ig-art-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ig-phrase-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 8px 6px;
}

.ig-phrase-tag {
  align-self: flex-start;
  padding: 5px 12px;
  border-radius: 9999px;
  background: var(--color-caramel-soft);
  color: var(--color-caramel-ink);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.ig-phrase-sentence {
  font-size: 28px;
  color: var(--color-ink-secondary);
  line-height: 1.45;
}

.ig-phrase-chip {
  display: inline-block;
  margin-top: 6px;
  padding: 6px 14px;
  border-radius: 12px;
  background: var(--color-coral-soft);
  border: 2px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 38px;
  font-weight: 700;
}

.ig-phrase-pinyin {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-ink);
}

.ig-phrase-meaning {
  font-size: 18px;
  color: var(--color-ink-secondary);
}

.ig-phrase-script {
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border);
  font-size: 14.5px;
  font-weight: 600;
  color: var(--color-ink-muted);
}

.ig-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.ig-cta {
  padding: 15px 30px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 20px;
  font-weight: 700;
  box-shadow: 0 8px 20px -6px rgba(199, 55, 46, 0.5);
}

.ig-domain {
  font-family: var(--font-serif);
  font-size: 24px;
  font-weight: 600;
  color: var(--color-ink);
}
"""
    body = f"""
<div class="ig-post">
  <header class="ig-top">
    <div class="brand-lockup">
      <div class="ig-brand-avatar">{ctx.boba["boba-waving"]}</div>
      <span class="ig-brand-name">Bubbly Chinese</span>
    </div>
    <div class="ig-handle-pill">
      <span class="domain-dot"></span>
      <span>@bubbly.chinese</span>
    </div>
  </header>

  <section class="ig-hero-copy">
    <p class="ig-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
    <h1 class="ig-title">Learn real-life Chinese, fun and fast with Ines.</h1>
    <p class="ig-sub">Warm 1-on-1 Zoom classes paired with our calm story-driven reading app.</p>
  </section>

  <section class="ig-feature-card">
    <div class="ig-art-wrap">
      <img src="{ctx.taipei_tea_uri}" alt="Taipei tea street illustration" />
    </div>
    <div class="ig-phrase-panel">
      <span class="ig-phrase-tag">Tap to Explore</span>
      <div class="ig-phrase-sentence cjk">
        今天喝<br />
        <span class="ig-phrase-chip">珍珠奶茶</span>
      </div>
      <div>
        <div class="ig-phrase-pinyin">zhēnzhū nǎichá</div>
        <div class="ig-phrase-meaning">bubble tea · boba milk tea</div>
      </div>
      <div class="ig-phrase-script">Traditional &amp; Simplified Chinese</div>
    </div>
  </section>

  <footer class="ig-bottom">
    <span class="ig-cta">Book Free 30-Min Call</span>
    <span class="ig-domain">bubblychinese.academy</span>
  </footer>
</div>
"""
    return wrap_html(css, body)


def template_instagram_story_intro(ctx: AssetContext) -> str:
    css = build_base_css(ctx, 1080, 1920) + """
.story-canvas {
  position: relative;
  width: 1080px;
  height: 1920px;
  /* Keep top 250px and bottom 280px UI overlays free of essential text/logos */
  padding: 265px 68px 295px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background:
    radial-gradient(circle at 86% 18%, rgba(224, 72, 62, 0.13) 0%, transparent 40%),
    radial-gradient(circle at 14% 82%, rgba(169, 117, 62, 0.16) 0%, transparent 44%),
    linear-gradient(160deg, #FAF6EE 0%, #F2E7D5 100%);
}

.story-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.story-avatar {
  width: 74px;
  height: 74px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2.5px solid var(--color-border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 7px;
}

.story-avatar svg {
  width: 56px;
  height: 56px;
}

.story-brand-name {
  font-family: var(--font-serif);
  font-size: 40px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.story-handle {
  padding: 12px 22px;
  border-radius: 9999px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  font-size: 20px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}

.story-hero {
  margin-top: 8px;
}

.story-eyebrow {
  margin: 0 0 14px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--color-caramel-dark);
}

.story-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 68px;
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.025em;
  color: var(--color-ink);
}

.story-card {
  padding: 22px;
  border-radius: 32px;
  background: var(--color-surface);
  border: 2px solid var(--color-border);
  box-shadow: 0 24px 50px -20px rgba(58, 38, 24, 0.20);
  display: grid;
  grid-template-columns: 440px 1fr;
  gap: 26px;
  align-items: center;
}

.story-photo-wrap {
  width: 440px;
  height: 556px;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid var(--color-border);
}

.story-photo-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 12%;
  display: block;
}

.story-bio-col {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 18px;
  padding: 8px 6px;
  height: 100%;
}

.story-cjk-pill {
  align-self: flex-start;
  padding: 9px 18px;
  border-radius: 14px;
  background: var(--color-coral-soft);
  border: 1.5px solid #F2B5B0;
  color: var(--color-coral-ink);
  font-size: 24px;
  font-weight: 700;
}

.story-caption-title {
  font-family: var(--font-serif);
  font-size: 38px;
  font-weight: 600;
  line-height: 1.12;
  color: var(--color-ink);
  margin: 0 0 12px;
}

.story-caption-sub {
  font-size: 22px;
  line-height: 1.45;
  color: var(--color-ink-secondary);
  margin: 0;
}

.story-mascot-note {
  padding-top: 16px;
  border-top: 1.5px solid var(--color-border);
  display: flex;
  align-items: center;
  gap: 14px;
}

.story-mascot-note svg {
  width: 58px;
  height: 58px;
  flex-shrink: 0;
}

.story-mascot-text {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--color-ink-muted);
}

.story-points {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.story-point {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 22px;
  border-radius: 20px;
  background: var(--color-surface);
  border: 1.5px solid var(--color-border);
  font-size: 24px;
  font-weight: 600;
  color: var(--color-ink);
}

.story-point-dot {
  width: 14px;
  height: 14px;
  border-radius: 9999px;
  background: var(--color-coral);
  flex-shrink: 0;
}

.story-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.story-cta {
  width: 100%;
  text-align: center;
  padding: 22px 32px;
  border-radius: 9999px;
  background: var(--color-coral-dark);
  color: var(--color-surface);
  font-size: 27px;
  font-weight: 700;
  box-shadow: 0 12px 26px -8px rgba(199, 55, 46, 0.48);
}

.story-domain {
  font-size: 22px;
  font-weight: 600;
  color: var(--color-ink-secondary);
}
"""
    body = f"""
<div class="story-canvas">
  <header class="story-header">
    <div class="brand-lockup" style="gap: 16px;">
      <div class="story-avatar">{ctx.boba["boba-waving"]}</div>
      <span class="story-brand-name">Bubbly Chinese</span>
    </div>
    <span class="story-handle">@bubbly.chinese</span>
  </header>

  <section class="story-hero">
    <p class="story-eyebrow">1-on-1 Mandarin Coaching · From Taiwan</p>
    <h1 class="story-title">Learn real-life Chinese, fun &amp; fast with Ines.</h1>
  </section>

  <section class="story-card">
    <div class="story-photo-wrap">
      <img src="{ctx.ines_portrait_uri}" alt="Ines portrait" />
    </div>
    <div class="story-bio-col">
      <span class="story-cjk-pill cjk">台灣華語</span>
      <div>
        <h2 class="story-caption-title">Meet Ines from Taiwan</h2>
        <p class="story-caption-sub">4+ years helping learners across 15+ countries speak natural everyday Mandarin.</p>
      </div>
      <div class="story-mascot-note">
        {ctx.boba["boba-waving"]}
        <span class="story-mascot-text">Real phrases beyond stiff textbooks</span>
      </div>
    </div>
  </section>

  <section class="story-points">
    <div class="story-point">
      <span class="story-point-dot"></span>
      <span>Warm 1-on-1 Zoom classes tailored to your pace</span>
    </div>
    <div class="story-point">
      <span class="story-point-dot"></span>
      <span>Traditional &amp; Simplified Chinese reading app</span>
    </div>
  </section>

  <footer class="story-footer">
    <div class="story-cta">Book Your Free 30-Min Call</div>
    <div class="story-domain">bubblychinese.academy</div>
  </footer>
</div>
"""
    return wrap_html(css, body)


def render_with_chrome(
    html_content: str,
    target_path: Path,
    width: int,
    height: int,
    *,
    output_format: str,
) -> None:
    scale_factor = 2 if width <= 1600 and height <= 900 else 1

    with tempfile.TemporaryDirectory(prefix="bc-social-render-") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        html_file = tmp_dir / "canvas.html"
        raw_png = tmp_dir / "raw.png"
        user_data_dir = tmp_dir / "chrome-profile"
        html_file.write_text(html_content, encoding="utf-8")

        env = os.environ.copy()
        env["DBUS_SESSION_BUS_ADDRESS"] = "/dev/null"

        cmd = [
            CHROME_BINARY,
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--hide-scrollbars",
            f"--user-data-dir={user_data_dir}",
            f"--window-size={width},{height}",
            f"--force-device-scale-factor={scale_factor}",
            "--virtual-time-budget=3000",
            f"--screenshot={raw_png}",
            html_file.as_uri(),
        ]
        result = subprocess.run(
            cmd,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode != 0 or not raw_png.exists():
            raise RuntimeError(
                f"Chrome screenshot failed for {target_path} (exit {result.returncode}):\n"
                f"STDOUT: {result.stdout}\nSTDERR: {result.stderr}"
            )

        target_path.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(raw_png) as img:
            src_w, src_h = img.size
            expected_ratio = width / height
            actual_ratio = src_w / src_h
            if abs(actual_ratio - expected_ratio) > 0.02:
                raise RuntimeError(
                    f"Unexpected aspect ratio for {target_path.name}: "
                    f"captured {src_w}x{src_h}, expected ratio matching {width}x{height}"
                )

            if (src_w, src_h) != (width, height):
                resized = img.resize((width, height), Image.Resampling.LANCZOS)
            else:
                resized = img.copy()

            if output_format == "JPEG":
                resized.convert("RGB").save(
                    target_path,
                    format="JPEG",
                    quality=92,
                    optimize=True,
                    progressive=True,
                )
            elif output_format == "PNG":
                resized.save(target_path, format="PNG", optimize=True)
            else:
                raise ValueError(f"Unsupported output format: {output_format}")

    print(f"Generated {target_path.relative_to(REPO_ROOT)} ({width}x{height} {output_format})")


def generate_favicon_ico() -> None:
    source_png = WEB_PUBLIC_DIR / "icon-512.png"
    target_ico = WEB_PUBLIC_DIR / "favicon.ico"
    with Image.open(source_png) as icon_img:
        rgba = icon_img.convert("RGBA")
        rgba.save(
            target_ico,
            format="ICO",
            sizes=[(16, 16), (32, 32), (48, 48)],
        )
    print(f"Generated {target_ico.relative_to(REPO_ROOT)} (16x16, 32x32, 48x48 ICO)")


def write_social_readme() -> None:
    readme_path = SOCIAL_KIT_DIR / "README.md"
    content = """# Bubbly Chinese Social Media Brand Kit

Ready-to-upload social avatars, banners, and promo cards matching the Bubbly Chinese editorial design system.

| File | Platform / Use | Dimensions | Safe-Zone Notes |
| --- | --- | --- | --- |
| `profile-avatar-boba.png` | Brand avatar (YouTube, X, Instagram, etc.) | `1080×1080` PNG | Centered circular medallion safe for round platform crops |
| `profile-avatar-ines.png` | Personal/Founder avatar with Boba badge | `1080×1080` PNG | Face & Boba pin positioned inside full circular crop |
| `youtube-banner.png` | YouTube Channel Art | `2560×1440` PNG | All logos, mascot & text sit inside the `1546×423` center safe zone |
| `linkedin-banner.png` | LinkedIn Profile / Company Banner | `1584×396` PNG | Left `420px` clear for profile-photo overlap |
| `instagram-post-intro.png` | Instagram Feed 1:1 launch/intro card | `1080×1080` PNG | Full 4:3 Taipei tea street illustration & phrase preview |
| `instagram-story-intro.png` | Instagram Story / Reel cover (9:16) | `1080×1920` PNG | Top `250px` & bottom `280px` UI overlays kept clear |

## Regenerating Assets

Both the website Open Graph cards (`apps/web/public/images/og-*.jpg`), multi-size `apps/web/public/favicon.ico`, and all assets in this directory are generated reproducibly from repo fonts, vector mascots, and photography:

```bash
python3 scripts/generate-social-assets.py
```
"""
    SOCIAL_KIT_DIR.mkdir(parents=True, exist_ok=True)
    readme_path.write_text(content, encoding="utf-8")
    print(f"Generated {readme_path.relative_to(REPO_ROOT)}")


def main() -> None:
    ctx = AssetContext()

    jobs: Iterable[tuple[Path, int, int, str, str]] = [
        # Website Open Graph / Twitter cards (1200x630 progressive JPEG)
        (WEB_IMAGES_DIR / "og-cover.jpg", 1200, 630, "JPEG", template_og_cover(ctx)),
        (WEB_IMAGES_DIR / "og-courses.jpg", 1200, 630, "JPEG", template_og_courses(ctx)),
        (WEB_IMAGES_DIR / "og-about.jpg", 1200, 630, "JPEG", template_og_about(ctx)),
        (WEB_IMAGES_DIR / "og-pricing.jpg", 1200, 630, "JPEG", template_og_pricing(ctx)),
        (WEB_IMAGES_DIR / "og-book.jpg", 1200, 630, "JPEG", template_og_book(ctx)),
        # Social media brand kit (optimized PNG)
        (
            SOCIAL_KIT_DIR / "profile-avatar-boba.png",
            1080,
            1080,
            "PNG",
            template_profile_avatar_boba(ctx),
        ),
        (
            SOCIAL_KIT_DIR / "profile-avatar-ines.png",
            1080,
            1080,
            "PNG",
            template_profile_avatar_ines(ctx),
        ),
        (
            SOCIAL_KIT_DIR / "youtube-banner.png",
            2560,
            1440,
            "PNG",
            template_youtube_banner(ctx),
        ),
        (
            SOCIAL_KIT_DIR / "linkedin-banner.png",
            1584,
            396,
            "PNG",
            template_linkedin_banner(ctx),
        ),
        (
            SOCIAL_KIT_DIR / "instagram-post-intro.png",
            1080,
            1080,
            "PNG",
            template_instagram_post_intro(ctx),
        ),
        (
            SOCIAL_KIT_DIR / "instagram-story-intro.png",
            1080,
            1920,
            "PNG",
            template_instagram_story_intro(ctx),
        ),
    ]

    for target_path, width, height, fmt, html_doc in jobs:
        render_with_chrome(html_doc, target_path, width, height, output_format=fmt)

    generate_favicon_ico()
    write_social_readme()


if __name__ == "__main__":
    main()
