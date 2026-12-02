"""Photo treatments for the "xerox punk" style test (2026-12-02).

Turns a cut-out player photo (PNG with transparency) into one of the looks tried for Primeball:
  xerox      grainy photocopy, two tones (paper + ink), optional motion smear  -> posters, content
  duotone    smooth high-contrast b/w on transparency (multiply over red)      -> draft-list thumbnails
  posterize  four flat tones                                                   -> cards, board

Usage: python3 scripts/xeroxPortrait.py IN.png OUT.png --mode xerox [--scale 5] [--smear 0.56]
Only for previews with test photos; publish with freely licensed photos (see TODO "Styl contentu").
"""
import argparse
import random

from PIL import Image, ImageChops, ImageFilter, ImageOps


def xerox(im, scale=5, thr=116, noise=46, smear=None):
    W, H = im.width * scale, im.height * scale
    im = im.resize((W, H), Image.BICUBIC)
    a = im.split()[3].point(lambda v: 255 if v > 140 else 0)
    g = ImageOps.autocontrast(ImageOps.grayscale(im.convert('RGB')), cutoff=4).filter(ImageFilter.UnsharpMask(4, 180, 2))
    if smear is not None:
        x0 = int(W * smear)
        px, pa = g.load(), a.load()
        for y in range(H):
            base, ab = px[x0, y], pa[x0, y]
            for x in range(x0, W):
                t = (x - x0) / (W - x0)
                px[x, y] = max(0, min(255, int(base * (1 - t * 0.3) + random.randint(-18, 18) * t)))
                if ab:
                    pa[x, y] = 255
    g = ImageChops.add(g, Image.effect_noise((W, H), noise), scale=1.0, offset=-128)
    ink = ImageChops.multiply(g.point(lambda v: 255 if v < thr else 0), a)
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    out.paste((243, 238, 228, 255), mask=a)
    out.paste((17, 17, 17, 255), mask=ink)
    return out


def duotone(im, scale=3):
    a = im.split()[3]
    g = ImageOps.autocontrast(ImageOps.grayscale(im.convert('RGB')), cutoff=2).filter(ImageFilter.UnsharpMask(2, 120, 2))
    return Image.merge('RGBA', (g, g, g, a)).resize((im.width * scale, im.height * scale), Image.LANCZOS)


def posterize(im, scale=3):
    a = im.split()[3]
    g = ImageOps.autocontrast(ImageOps.grayscale(im.convert('RGB')), cutoff=2)
    p = ImageOps.autocontrast(ImageOps.posterize(g.convert('RGB'), 2).convert('L'))
    return Image.merge('RGBA', (p, p, p, a)).resize((im.width * scale, im.height * scale), Image.NEAREST)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--mode', choices=['xerox', 'duotone', 'posterize'], default='xerox')
    ap.add_argument('--scale', type=int, default=None)
    ap.add_argument('--smear', type=float, default=None)
    a = ap.parse_args()
    random.seed(3)
    img = Image.open(a.src).convert('RGBA')
    if a.mode == 'xerox':
        out = xerox(img, scale=a.scale or 5, smear=a.smear)
    elif a.mode == 'duotone':
        out = duotone(img, scale=a.scale or 3)
    else:
        out = posterize(img, scale=a.scale or 3)
    out.save(a.dst)
