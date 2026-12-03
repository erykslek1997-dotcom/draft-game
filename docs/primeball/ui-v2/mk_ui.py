import base64, io
from PIL import Image, ImageOps, ImageFilter, ImageChops

HS = '/home/user/draft-game/public/headshots/'
hx = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
mix = lambda a, b, f: tuple(int(a[k] * (1 - f) + b[k] * f) for k in range(3))
PAPER = (243, 238, 228)


def photo(pid, primary, scale=4):
    im = Image.open(f'{HS}{pid}.png').convert('RGBA')
    im = im.resize((im.width * scale, im.height * scale), Image.LANCZOS)
    a = im.split()[3]
    g = ImageOps.autocontrast(ImageOps.grayscale(im.convert('RGB')), cutoff=2).filter(ImageFilter.UnsharpMask(3, 100, 2))
    g = g.point(lambda v: int(55 + v * 200 / 255))
    g = ImageChops.add(g, Image.effect_noise(g.size, 10), 1, -128)
    P = hx(primary)
    G=lambda v:(v,v,v)
    stops = [(0, (16, 15, 15)), (0.45, mix(G(95), P, 0.5)), (0.75, mix(mix(P, PAPER, 0.45), G(200), 0.4)), (1, PAPER)]
    lut = []
    for i in range(256):
        t = i / 255
        for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
            if t0 <= t <= t1:
                lut.append(mix(c0, c1, (t - t0) / (t1 - t0))); break
    rgb = Image.merge('RGB', [g.point([lut[i][k] for i in range(256)]) for k in range(3)])
    out = Image.new('RGBA', g.size, (0, 0, 0, 0)); out.paste(rgb, mask=a)
    b = io.BytesIO(); out.save(b, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode()


RED = '#E0352B'
head = open(__file__.rsplit('/',1)[0]+'/poster-base.html').read().split('<div class="w">')[0]
css = '''<style>
body{background:#151515}
.s{position:relative;width:390px;height:844px;overflow:hidden;background:#0B0B0C;color:#EDEAE3;font-family:'Archivo Narrow'}
.paper{background:#E7E1D3;color:#111}
.an{font-family:Anton,sans-serif;text-transform:uppercase;line-height:.9;white-space:nowrap}
.cp{font-family:'Courier Prime',monospace}
.lab{font:700 10px 'Archivo Narrow';letter-spacing:.08em;text-transform:uppercase}
.dock{position:absolute;left:0;right:0;bottom:0;height:58px;display:flex;background:#0B0B0C;border-top:1px solid rgba(237,234,227,.18)}
.dock div{flex:1;display:grid;place-items:center;font:400 16px Anton;text-transform:uppercase;letter-spacing:.04em;color:#8a857c}
.dock .on{color:#EDEAE3;box-shadow:inset 0 3px 0 #E0352B}
.row{display:grid;grid-template-columns:46px 1fr 50px 62px;gap:10px;align-items:center;padding:8px 16px;border-top:1px solid rgba(237,234,227,.14)}
.ph{width:46px;height:46px;overflow:hidden;position:relative}.ph img{position:absolute;left:-14px;top:0;width:76px}
.btn{font:400 15px Anton;text-transform:uppercase;letter-spacing:.04em;text-align:center;padding:7px 0;border:1.5px solid rgba(237,234,227,.6)}
.n{color:#aaa;font:700 11px monospace;margin:0 0 8px}
</style>'''
grid = ''.join(f'<div style="position:absolute;left:0;right:0;top:{y}px;height:1px;background:rgba(237,234,227,.06)"></div>' for y in range(60, 844, 64)) + ''.join(f'<div style="position:absolute;top:0;bottom:0;left:{x}px;width:1px;background:rgba(237,234,227,.06)"></div>' for x in range(30, 390, 64)) + ''.join(f'<i style="position:absolute;left:{x - 1}px;top:{y - 1}px;width:3px;height:3px;border-radius:50%;background:rgba(237,234,227,.26)"></i>' for y in range(60, 844, 64) for x in range(30, 390, 64))
tx = '<svg class="paperTx" width="390" height="844"><rect width="100%" height="100%" filter="url(#pn)"/></svg>'
tear = 'clip-path:polygon(0 3%,8% 0,20% 3%,35% 0,50% 3%,65% 0,80% 3%,92% 0,100% 2%,100% 100%,0 100%)'

SHAQ = photo(406, '#552583')
# ---------- MENU ----------
menu = f'''<div class="s">{grid}
<div style="position:absolute;left:16px;right:16px;top:16px;display:flex;justify-content:space-between" class="lab"><span>Primeball · wed 03.12</span><span style="color:{RED}">Lvl 4 · 120 xp</span></div>
<div class="an mega" style="position:absolute;left:12px;top:40px;font-size:78px">Prime<span style="color:{RED}">ball.</span></div>
<div class="cp" style="position:absolute;left:16px;top:118px;font-size:11px;opacity:.8">/praɪm bɔːl/ n. every player at his peak.</div>
<div class="paper" style="position:absolute;left:12px;right:12px;top:150px;height:300px;overflow:hidden;{tear}">
 <div style="position:absolute;right:-30px;top:40px;width:230px;height:230px;border-radius:50%;background:#552583"></div>
 <img src="{SHAQ}" style="position:absolute;right:-40px;top:58px;width:270px">
 <span class="lab" style="position:absolute;left:14px;top:22px"><span style="background:{RED};color:#fff;padding:2px 6px">Today's daily · no. 112</span></span>
 <div class="an mega" style="position:absolute;left:12px;top:48px;font-size:72px">Draw</div><div class="an mega" style="position:absolute;left:12px;top:110px;font-size:72px;color:{RED}">Five.</div>
 <div class="cp" style="position:absolute;left:14px;top:186px;font-size:11px;line-height:1.45;width:160px">rule: teammates of<br>shaquille o'neal.<br>beat the cpu.</div>
 <div style="position:absolute;left:14px;bottom:16px;background:#111;color:#fff;font:400 18px Anton;padding:8px 16px;text-transform:uppercase">Play →</div>
 <span class="cp" style="position:absolute;right:12px;bottom:12px;font-size:10px">streak: 3 days</span>{tx}</div>
<div style="position:absolute;left:16px;right:16px;top:470px">
{"".join(f'<div style="display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid rgba(237,234,227,.2)"><span class="cp" style="color:{RED};font-size:12px">{n}</span><div><div class="an" style="font-size:26px">{t}</div><div class="cp" style="font-size:10.5px;opacity:.75;margin-top:2px">{d}</div></div><span class="lab" style="border:1px solid rgba(237,234,227,.5);padding:3px 6px">{m}</span></div>' for n, t, d, m in [('01', 'All-Time Draft', 'nine rounds. a season. a ring.', '30 min'), ('02', 'Mini Draft', 'sixteen gms. five rounds.', '8 min'), ('03', 'Duel', 'one on one. one game.', '5 min'), ('04', 'Prime Time', 'daily trivia. rare answers score.', 'new')])}
</div>
<div class="dock"><div class="on">Play</div><div>Dailies</div><div>Career</div></div>
{tx.replace('class="paperTx"', 'class="paperTx" style="opacity:.25"')}</div>'''

# ---------- DRAFT ----------
P = [('Kareem Abdul-Jabbar', 76003, '#00471B', 'C', "'71–73", '24.1', 'GOAT'), ('Kobe Bryant', 977, '#552583', 'SG', "'08–10", '21.2', 'Legend'), ('Kevin Durant', 201142, '#007AC1', 'PF', "'12–14", '19.3', 'Legend'), ("Shaquille O'Neal", 406, '#552583', 'C', "'99–01", '20.2', 'Legend'), ('Magic Johnson', 77142, '#552583', 'PG', "'89–91", '13.4', 'Legend'), ('Larry Bird', 1449, '#007A33', 'SF', "'85–87", '20.8', 'Legend'), ('John Stockton', 304, '#002B5C', 'PG', "'90–92", '12.1', 'MVP')]
import json
ids = json.load(open('/home/user/draft-game/src/data/headshotIds.json'))
rows = ''
for i, (n, pid, col, pos, yr, cap, tier) in enumerate(P):
    pid = ids.get(n, pid)
    img = photo(pid, col, 2)
    hot = 'background:rgba(224,53,43,.12);box-shadow:inset 3px 0 0 #E0352B;' if i == 0 else ''
    rows += f'''<div class="row" style="{hot}"><div class="ph" style="background:{col}"><img src="{img}"></div>
<div style="min-width:0"><div class="an" style="font-size:20px;overflow:hidden;text-overflow:ellipsis">{n}</div><div class="cp" style="font-size:10.5px;opacity:.8;margin-top:3px"><b style="background:#EDEAE3;color:#111;padding:0 3px">{pos}</b> {yr} · {tier.lower()}</div></div>
<div class="an" style="font-size:22px;text-align:right">{cap}</div><div class="btn" style="{'background:#E0352B;border-color:#E0352B' if i == 0 else ''}">Draft</div></div>'''
draft = f'''<div class="s">{grid}
<div style="position:relative;background:#0B0B0C;padding:14px 16px 12px;border-bottom:1px solid rgba(237,234,227,.2)">
 <div class="lab" style="display:flex;justify-content:space-between"><span style="color:{RED}">● On the clock · rd 1 · pick 8</span><span>0:41</span></div>
 <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:6px"><div class="an mega" style="font-size:52px">Your <span style="color:{RED}">pick.</span></div>
 <div style="text-align:right"><div class="an" style="font-size:34px">110.0</div><div class="cp" style="font-size:10px;opacity:.8">caps left · max 87.7</div></div></div></div>
<div style="display:flex;gap:4px;padding:10px 16px 0">{"".join(f'<div style="flex:1;border:1px dashed rgba(237,234,227,.45);text-align:center;padding:5px 0;font:400 13px Anton">{s}</div>' for s in ['PG', 'SG', 'SF', 'PF', 'C', 'B', 'B', 'B', 'B'])}</div>
<div style="display:flex;gap:16px;padding:12px 16px 8px;align-items:baseline"><span class="an" style="font-size:18px;border-bottom:2px solid {RED}">All</span>{"".join(f'<span class="an" style="font-size:18px;opacity:.55">{s}</span>' for s in ['PG', 'SG', 'SF', 'PF', 'C'])}<span class="cp" style="margin-left:auto;font-size:11px;opacity:.8">search_</span></div>
<div class="lab" style="display:grid;grid-template-columns:46px 1fr 50px 62px;gap:10px;padding:2px 16px 6px;opacity:.6"><span></span><span>Player · peak</span><span style="text-align:right">Caps</span><span></span></div>
{rows}
<div class="dock"><div class="on">Your pick</div><div>Board</div><div>Team 0/9</div><div>Desk 3</div></div></div>'''

# ---------- RESULTS ----------
five = [('Stockton', 304, '#002B5C', 'PG'), ('Jordan', 893, '#CE1141', 'SG'), ('Bird', 1449, '#007A33', 'SF'), ('Kawhi', 202695, '#C8102E', 'SF'), ('Robinson', 764, '#000000', 'C')]
cards = ''.join(f'''<div style="width:68px"><div style="height:74px;background:{c if c != '#000000' else '#444'};overflow:hidden;position:relative"><img src="{photo(ids.get({'Stockton':'John Stockton','Jordan':'Michael Jordan','Bird':'Larry Bird','Kawhi':'Kawhi Leonard','Robinson':'David Robinson'}[n], pid), c if c != '#000000' else '#666666', 2)}" style="position:absolute;left:-14px;top:2px;width:98px"></div><div class="an" style="font-size:14px;margin-top:4px">{n}</div><div class="cp" style="font-size:9px;opacity:.7">{p}</div></div>''' for n, pid, c, p in five)
res = f'''<div class="s paper" style="background:#E7E1D3">
<div style="position:absolute;left:16px;right:16px;top:16px;display:flex;justify-content:space-between" class="lab"><span>Primeball · season report</span><span>No. 0142</span></div>
<div style="position:absolute;left:16px;right:16px;top:36px;height:1px;background:rgba(0,0,0,.3)"></div>
<div class="cp" style="position:absolute;left:16px;top:48px;font-size:11px;line-height:1.5">// el paso scorpions<br>record 64–18 · seed 1 west</div>
<div class="an mega" style="position:absolute;left:12px;top:96px;font-size:96px">Champions</div>
<div class="an mega" style="position:absolute;left:12px;top:178px;font-size:64px;color:{RED}">in six.</div>
<svg style="position:absolute;right:20px;top:56px" width="44" height="44"><g filter="url(#brush)" stroke="#E0352B" stroke-width="7" stroke-linecap="round"><line x1="6" y1="6" x2="38" y2="38"/><line x1="38" y1="6" x2="6" y2="38"/></g></svg>
<div style="position:absolute;left:16px;right:16px;top:262px;display:flex;justify-content:space-between">{cards}</div>
<div style="position:absolute;left:0;right:0;top:400px;bottom:58px;background:#0B0B0C;color:#EDEAE3;overflow:hidden">{grid}
 <div class="lab" style="position:absolute;left:16px;top:16px">Finals · vs Boston Bulldogs</div>
 {"".join(f'<div style="position:absolute;left:{16 + i * 58}px;top:40px;width:50px;text-align:center"><div class="an" style="font-size:26px;color:{RED if w else "#8a857c"}">{"W" if w else "L"}</div><div class="cp" style="font-size:10px">{s}</div></div>' for i, (w, s) in enumerate([(1, '112–98'), (1, '104–99'), (0, '95–101'), (1, '118–110'), (0, '99–103'), (1, '121–108')]))}
 <div class="lab" style="position:absolute;left:16px;top:118px">Finals MVP</div><div class="an" style="position:absolute;left:16px;top:134px;font-size:40px">Michael <span style="color:{RED}">Jordan</span></div><div class="cp" style="position:absolute;left:16px;top:180px;font-size:11px">33.2 pts · 6.1 reb · 5.8 ast</div>
 <div style="position:absolute;left:16px;right:16px;top:220px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">{"".join(f'<div style="border-top:2px solid {c};padding-top:6px"><span class="lab" style="opacity:.75">{k}</span><div class="an" style="font-size:30px;color:{c}">{v}</div></div>' for k, v, c in [('Overall', '93.4', '#EDEAE3'), ('Off rtg', '+9.1', RED), ('Def rtg', '−5.2', '#EDEAE3')])}</div>
 <div style="position:absolute;left:16px;right:16px;top:300px;display:flex;gap:8px"><div style="flex:1;background:{RED};color:#fff;text-align:center;font:400 18px Anton;padding:10px 0;text-transform:uppercase">Share poster</div><div style="flex:1;border:1.5px solid rgba(237,234,227,.6);text-align:center;font:400 18px Anton;padding:9px 0;text-transform:uppercase">Draft again</div></div>
</div>
<div class="dock"><div>Draft</div><div class="on">Season</div><div>Team</div></div>{tx}</div>'''

html = head.replace('</head>', css + '</head>') + '<div class="w" style="display:flex;gap:26px;padding:26px">' + ''.join(f'<div><p class="n">{l}</p>{s}</div>' for l, s in [('menu', menu), ('draft list', draft), ('season results', res)]) + '<p style="color:#777;font:11px monospace;align-self:flex-end">preview only · NBA headshots, sample data</p></div></body></html>'
open('ui3.html', 'w').write(html)
print('ok')
