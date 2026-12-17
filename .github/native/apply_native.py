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
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
]
ins = ''.join('<uses-permission android:name="%s" />\n    ' % p for p in perms if p not in s)
if ins:
    s = s.replace('</manifest>', '    ' + ins + '</manifest>')

if '.KeepAliveService' not in s:
    svc = '<service android:name=".KeepAliveService" android:foregroundServiceType="dataSync" android:exported="false" />\n    '
    s = s.replace('</application>', svc + '</application>')

open(mf, 'w', encoding='utf-8').write(s)

keystore_src = os.path.normpath(os.path.join(src, '..', 'keystore', 'debug.keystore'))
app_dir = os.path.join(root, 'app')
shutil.copy(keystore_src, os.path.join(app_dir, 'stable-debug.keystore'))

gradle_path = os.path.join(app_dir, 'build.gradle')
g = open(gradle_path, encoding='utf-8').read()
if 'stable-debug.keystore' not in g:
    block = (
        "    signingConfigs {\n"
        "        debug {\n"
        "            storeFile file('stable-debug.keystore')\n"
        "            storeType 'PKCS12'\n"
        "            storePassword 'android'\n"
        "            keyAlias 'androiddebugkey'\n"
        "            keyPassword 'android'\n"
        "        }\n"
        "    }\n\n"
    )
    g = g.replace('android {\n', 'android {\n' + block, 1)
    open(gradle_path, 'w', encoding='utf-8').write(g)

print('service natif + signature stable injectes : OK')
