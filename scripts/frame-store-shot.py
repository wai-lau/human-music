#!/usr/bin/env python3
"""Frames a 1280x800 Chrome Web Store screenshot in the style of the Old/New shots: a small
"HUMAN MUSIC" label, a heading and one line of text over the dark background, with the
screenshot below, rounded and scaled to fit.
Usage: scripts/frame-store-shot.py <shot.png> <out.png> "<heading>" "<line>\""""
import sys
from PIL import Image, ImageDraw, ImageFont

W, H, S = 1280, 800, 2  # drawn at S times and scaled down for smooth edges
BG, LABEL, TEXT, MUTED = (22, 23, 28), (122, 162, 247), (240, 240, 245), (170, 172, 182)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans{}.ttf'


def font(size, bold=False):
    return ImageFont.truetype(FONT.format('-Bold' if bold else ''), size * S)


def centred(draw, y, text, f, fill):
    width = draw.textlength(text, font=f)
    draw.text(((W * S - width) / 2, y * S), text, font=f, fill=fill)


def main(shot_path, out_path, heading, line):
    canvas = Image.new('RGB', (W * S, H * S), BG)
    draw = ImageDraw.Draw(canvas)
    centred(draw, 38, 'HUMAN MUSIC', font(15, True), LABEL)
    centred(draw, 64, heading, font(42, True), TEXT)
    centred(draw, 128, line, font(20), MUTED)
    top, margin = 186, 48                       # where the screenshot area starts; side margin
    shot = Image.open(shot_path).convert('RGB')
    scale = min((W - 2 * margin) * S / shot.width, (H - top - margin) * S / shot.height)
    shot = shot.resize((round(shot.width * scale), round(shot.height * scale)), Image.LANCZOS)
    mask = Image.new('L', shot.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, shot.width - 1, shot.height - 1),
                                           radius=12 * S, fill=255)
    canvas.paste(shot, ((W * S - shot.width) // 2, top * S), mask)
    canvas.resize((W, H), Image.LANCZOS).save(out_path, optimize=True)


if __name__ == '__main__':
    main(*sys.argv[1:5])
