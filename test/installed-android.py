"""Exercise the release WebView and Android's document picker on a clean CI emulator."""
import json
import os
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET


def adb(*args):
    return subprocess.check_output(['adb', *args], text=True, timeout=60).strip()


def find(pattern, tap=False):
    # Use Android accessibility labels, not fixed screen sizes or a debuggable APK.
    deadline = time.monotonic() + 35
    labels = []
    while time.monotonic() < deadline:
        dump = adb('shell', 'uiautomator', 'dump', '/sdcard/screen.xml')
        if 'dumped to' not in dump:
            continue
        screen = ET.fromstring(adb('exec-out', 'cat', '/sdcard/screen.xml'))
        labels = []
        for node in screen.iter('node'):
            for label in (node.get('text'), node.get('content-desc')):
                if not label:
                    continue
                labels.append(label[:40])
                if re.search(pattern, label, re.I):
                    x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', node.get('bounds')))
                    if x1 >= x2 or y1 >= y2:
                        continue
                    if tap:
                        adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
                    return label
    raise RuntimeError(f'Missing {pattern!r}. Visible: {labels[:25]}')


def check():
    app = json.loads(Path('capacitor.config.json').read_text())['appId']
    launch = ('shell', 'am', 'start', '-W', '-n', f'{app}/.MainActivity')
    back = ('shell', 'input', 'keyevent', 'BACK')
    adb('shell', 'svc', 'wifi', 'disable')
    adb('shell', 'svc', 'data', 'disable')
    adb('install', 'dist/Nepali-Tools-Android.apk')
    # A stale install would still pass the other checks, so compare the version too.
    expected = json.loads(Path('package.json').read_text())['version']
    assert f'versionName={expected}' in adb('shell', 'dumpsys', 'package', app), 'Installed app is not the expected version'
    adb(*launch)
    find(r'^Nepali Calendar\b', tap=True)
    find('Previous month|Next month|Search calendar')
    adb(*back)
    find('^Backup & restore', tap=True)
    find('No full backup made yet')

    # First cancel the picker (Back can dismiss the keyboard before the picker).
    find('Back up as JSON', tap=True)
    find('^Save$')
    adb(*back)
    if find('^Save$|No full backup made yet').lower() == 'save':
        adb(*back)
    find('No full backup made yet')
    find('Back up as JSON', tap=True)
    find('^Save$', tap=True)
    find('Last full backup: today')
    # Read the file Android actually saved, not just the dashboard success message.
    saved = adb('exec-out', 'cat /sdcard/Download/nepali-tools-backup-*.json')
    snapshot = json.loads(saved)
    dashboard = Path('index.html').read_text()
    backup_version = int(re.search(r'const BK_VER=(\d+)', dashboard).group(1))
    assert snapshot['app'] == 'nepali-tools-all' and snapshot['v'] == backup_version
    assert 'calendar' in snapshot['tools']['prefs']['recent']
    adb(*back)
    find('Search tools|Date converter')
    adb('shell', 'am', 'force-stop', app)
    adb(*launch)
    find('^Backup & restore', tap=True)
    find('Last full backup: today')
    print('Offline calendar, Back, cancel, JSON contents and persistence verified.')


if __name__ == '__main__':
    if os.environ.get('RUNNER_ENVIRONMENT') != 'github-hosted':
        raise SystemExit('Run only on a disposable GitHub-hosted emulator.')
    try:
        check()
    except Exception as error:
        print('::error::' + str(error))
        print(adb('logcat', '-d', '-b', 'crash', '-t', '80'))
        raise
