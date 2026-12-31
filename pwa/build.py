"""Baut aus app/ die installierbare Fassung. Aufruf: python3 build.py <app-Ordner> <Zielordner>"""
import hashlib, json, pathlib, re, shutil, subprocess, sys, tempfile
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); here = pathlib.Path(__file__).parent
out.mkdir(parents=True, exist_ok=True)
for f in ['style.css', 'targets.js', 'vision.js', 'app.js']: shutil.copy(src / f, out / f)
for d in ['fonts', 'icons']: shutil.copytree(here / d, out / d, dirs_exist_ok=True)
h = (src / 'index.html').read_text()
h, n = re.subn(r'<link rel="stylesheet" href="https://fonts.googleapis[^>]*>', '<link rel="stylesheet" href="fonts/fonts.css">', h); assert n == 1
head = '''<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/180.png">
<link rel="icon" type="image/png" href="icons/192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Schießtraining">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#171717" media="(prefers-color-scheme: dark)">
</head>'''
h = h.replace('</head>', head, 1).replace('</body>', "<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})</script>\n</body>", 1)
(out / 'index.html').write_text(h)
(out / 'manifest.webmanifest').write_text(json.dumps({'name': 'Schießtraining', 'short_name': 'Schießtraining', 'lang': 'de', 'id': './', 'start_url': './', 'scope': './', 'display': 'standalone', 'background_color': '#ffffff', 'theme_color': '#ffffff',
  'icons': [{'src': f'icons/{s}.png', 'sizes': f'{s}x{s}', 'type': 'image/png', 'purpose': 'any'} for s in (192, 512)] + [{'src': 'icons/512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]}, ensure_ascii=False, indent=1))
fs = sorted(str(p.relative_to(out)) for p in out.rglob('*') if p.is_file() and p.name not in ('sw.js', '.nojekyll'))
hs = hashlib.sha256((here / 'sw.js').read_bytes() + b''.join((out / f).read_bytes() for f in fs)).hexdigest()[:10]
(out / 'sw.js').write_text((here / 'sw.js').read_text().replace('__HASH__', hs).replace('__FILES__', json.dumps(['./'] + fs)))
(out / '.nojekyll').write_text('')
print(hs, len(fs), 'Dateien')
