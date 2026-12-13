import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
modules = Path(sys.argv[1]).resolve()
assets = root / "assets"
html = (root / "index.html").read_text(encoding="utf-8")

with tempfile.TemporaryDirectory() as directory:
    work = Path(directory)
    (work / "input.css").write_text("@tailwind base; @tailwind utilities;")
    (work / "tailwind.config.cjs").write_text("""
module.exports = {
    safelist: [{pattern: /^(ring|text|bg)-(rose|emerald|sky|purple|amber)-500$/}],
    theme: {extend: {
        colors: {cyber: {surface: '#090910'}},
        zIndex: {5: '5'},
        animation: {'pop-in': 'popIn .2s ease-out forwards'},
        keyframes: {popIn: {
            '0%': {opacity: 0, transform: 'translate(-50%,-50%) scale(.85)'},
            '100%': {opacity: 1, transform: 'translate(-50%,-50%) scale(1)'}
        }}
    }}
};
""")
    subprocess.run(
        ["node", modules / "tailwindcss/lib/cli.js", "-i", work / "input.css",
         "-c", work / "tailwind.config.cjs", "--content", "./index.html",
         "-m", "-o", assets / "utilities.css"],
        cwd=root, check=True, env={**os.environ, "BROWSERSLIST_IGNORE_OLD_DATA": "1"},
    )

phosphor = modules / "@phosphor-icons/web"
names = set(re.findall(r"\bph-([a-z]+(?:-[a-z]+)*)\b", html))
names.update(("check-circle", "x-circle", "warning", "info"))
css = []
for weight, selector, font in [
    ("regular", "ph", "Phosphor"),
    ("fill", "ph-fill", "Phosphor-Fill"),
]:
    folder = phosphor / "src" / weight
    glyphs = re.findall(
        rf'\.{selector}\.ph-([a-z-]+):before\s*\{{\s*content: "\\([0-9a-f]+)";',
        (folder / "style.css").read_text(),
    )
    glyphs = [(name, code) for name, code in glyphs if name in names]
    filename = f"icons-{weight}.woff"
    subprocess.run(
        ["pyftsubset", folder / f"{font}.ttf", "--flavor=woff",
         f"--output-file={assets / filename}",
         "--unicodes=" + ",".join(code for _, code in glyphs)],
        check=True,
    )
    css.append(f'@font-face {{ font-family: "{font}"; src: url("{filename}") format("woff"); font-display: block; }}')
    css.append(f'.{selector} {{ font: normal 1em/1 "{font}"; }}')
    css.extend(f'.{selector}.ph-{name}::before {{ content: "\\{code}"; }}' for name, code in glyphs)
(assets / "icons.css").write_text("\n".join(css) + "\n", encoding="utf-8")
(assets / "third-party-licenses.txt").write_text(
    "Tailwind CSS\n" + (modules / "tailwindcss/LICENSE").read_text()
    + "\nPhosphor Icons\n" + (phosphor / "LICENSE").read_text(), encoding="utf-8",
)
