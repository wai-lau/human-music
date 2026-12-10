#!/usr/bin/env python3
"""Chrome Web Store promo tiles: the icon on a white circle with a drop shadow, over a
background image. Usage: scripts/make-promo-tile.py <background> <out.png> [contain] [WxH]
Size defaults to the small tile, 440x280; the marquee is 1400x560. By default the background
is cropped to fill the tile; `contain` fits all of it instead (pass `cover` to keep the crop
and give a size)."""
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 4  # drawn at S times the final size and scaled down for smooth edges
ICON = 'docs/icon-source.png'


def cover(img, w, h, focus_y=0.35):
    """Scale to cover w x h, crop around a vertical focus point (0 top, 1 bottom)."""
    scale = max(w / img.width, h / img.height)
    img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    x = (img.width - w) // 2
    y = min(max(0, round(img.height * focus_y - h / 2)), img.height - h)
    return img.crop((x, y, x + w, y + h))


def contain(img, w, h):
    """The whole photo, scaled to fit the height, over a blurred, darkened copy that fills
    the sides, so the photo is barely cropped."""
    fill = cover(img, w, h).filter(ImageFilter.GaussianBlur(h * 0.05))
    fill = Image.blend(fill, Image.new('RGB', (w, h), (0, 0, 0)), 0.35)
    scale = min(w / img.width, h / img.height)
    fit = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    fill.paste(fit, ((w - fit.width) // 2, (h - fit.height) // 2))
    return fill


def main(bg_path, out_path, fit='cover', size='440x280'):
    W, H = (int(n) for n in size.split('x'))
    w, h = W * S, H * S
    bg = Image.open(bg_path).convert('RGB')
    canvas = (contain(bg, w, h) if fit == 'contain' else cover(bg, w, h, 0.5)).convert('RGBA')
    d = round(h * 0.5)                       # white circle diameter
    cx, cy = w // 2, h // 2
    box = (cx - d // 2, cy - d // 2, cx + d // 2, cy + d // 2)
    shadow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    off = round(d * 0.04)
    shadow_box = (box[0], box[1] + off, box[2], box[3] + off)
    ImageDraw.Draw(shadow).ellipse(shadow_box, fill=(0, 0, 0, 150))
    canvas = Image.alpha_composite(canvas, shadow.filter(ImageFilter.GaussianBlur(d * 0.06)))
    disc = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(disc).ellipse(box, fill=(255, 255, 255, 255))
    canvas = Image.alpha_composite(canvas, disc)
    icon_d = round(d * 0.80)
    icon = Image.open(ICON).convert('RGBA').resize((icon_d, icon_d), Image.LANCZOS)
    mask = Image.new('L', (icon_d, icon_d), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, icon_d - 1, icon_d - 1), fill=255)
    canvas.paste(icon, (cx - icon_d // 2, cy - icon_d // 2), mask)
    canvas.convert('RGB').resize((W, H), Image.LANCZOS).save(out_path, optimize=True)


if __name__ == '__main__':
    main(*sys.argv[1:5])
