"""Resize approved Dishweaver artwork; never redraw or recolor it.
Run from the project root with Python 3 and Pillow installed.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import shutil

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'Assets/Dishweaver-Brand-Assets'
RES = ROOT / 'android/app/src/main/res'
WEB = ROOT / 'public/brand'
WEB.mkdir(parents=True, exist_ok=True)

def save_scaled(name, target, size):
    image = Image.open(SOURCE / name).convert('RGBA')
    assert image.width == image.height, name
    target.parent.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.Resampling.LANCZOS).save(target)

for density, scale in [('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)]:
    mipmap = RES / f'mipmap-{density}'
    size = round(48 * scale)
    save_scaled('dishweaver-app-icon-512.png', mipmap / 'ic_launcher.png', size)
    legacy = Image.open(mipmap / 'ic_launcher.png').convert('RGBA')
    mask = Image.new('L', (size * 4, size * 4))
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    legacy.putalpha(mask.resize((size, size), Image.Resampling.LANCZOS))
    legacy.save(mipmap / 'ic_launcher_round.png')
    for layer in ['foreground', 'background', 'monochrome']:
        save_scaled(f'dishweaver-adaptive-{layer}.png', RES / f'drawable-{density}' / f'dishweaver_{layer}.png', round(108 * scale))

# 864 px is exactly 288 dp at xxhdpi, with the approved safe-zone padding.
splash = RES / 'drawable-xxhdpi/dishweaver_splash_icon.png'
shutil.copy2(SOURCE / 'dishweaver-system-splash-icon.png', splash)
# Trim only transparent margins from the approved horizontal lockup.
logo = Image.open(SOURCE / 'dishweaver-logo-horizontal.png').convert('RGBA')
logo.crop(logo.getbbox()).save(WEB / 'dishweaver-logo.png')
for name in ['dishweaver-emblem-transparent.png', 'dishweaver-web-icon-192.png', 'dishweaver-web-icon-512.png']:
    shutil.copy2(SOURCE / name, WEB / name)
shutil.copy2(SOURCE / 'dishweaver-favicon.ico', ROOT / 'public/favicon.ico')
# No maskable designation: the handoff marks these as general-purpose web icons.
print('Generated launcher densities and web assets from the approved files.')
