import os
import shutil
import sys

root = sys.argv[1]
src = os.path.dirname(os.path.abspath(__file__))
pkg_dir = os.path.join(root, 'app', 'src', 'main', 'java', 'com', 'joriscarabia', 'poesiexxe')
os.makedirs(pkg_dir, exist_ok=True)

for f in ('KeepAliveService.java', 'BackgroundServicePlugin.java', 'MainActivity.java'):
    shutil.copy(os.path.join(src, f), os.path.join(pkg_dir, f))

mf = os.path.join(root, 'app', 'src', 'main', 'AndroidManifest.xml')
s = open(mf, encoding='utf-8').read()

perms = [
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
    'android.permission.WAKE_LOCK',
    'android.permission.POST_NOTIFICATIONS',
]
ins = ''.join('<uses-permission android:name="%s" />\n    ' % p for p in perms if p not in s)
if ins:
    s = s.replace('</manifest>', '    ' + ins + '</manifest>')

if '.KeepAliveService' not in s:
    svc = '<service android:name=".KeepAliveService" android:foregroundServiceType="dataSync" android:exported="false" />\n    '
    s = s.replace('</application>', svc + '</application>')

open(mf, 'w', encoding='utf-8').write(s)
print('service natif injecte : OK')
