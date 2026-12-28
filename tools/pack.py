# python tools/pack.py: собрать toshbaqa.zip из dist (index.html в корне) и проверить условия площадки.
import os, sys, zipfile
sys.stdout.reconfigure(encoding='utf-8')
z = zipfile.ZipFile('toshbaqa.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9)
for f in sorted(os.listdir('dist')): z.write(os.path.join('dist', f), f)
z.close(); z = zipfile.ZipFile('toshbaqa.zip'); n = z.namelist()
assert z.testzip() is None and {'index.html', 'style.css', 'game.js', 'tezcode-sdk.js', 'tezcode.json', 'LICENSES.txt'} == set(n), n
assert b'window.game=' not in z.read('game.js'), 'в сборку попала отладка'
print(f'toshbaqa.zip: {len(n)} файлов, {os.path.getsize("toshbaqa.zip") / 1e6:.2f} МБ')
