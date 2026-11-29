#!/usr/bin/env python3
"""Regenerates Nepali_Tools_All_in_One.html from index.html + the tool files.
Run after editing any tool:  python3 build_all_in_one.py
To add a tool: add it to FILES below AND to TOOLS in index.html.
A tool file is looked up by the name in FILES first, then by the href in index.html."""
import json, re, sys, pathlib

D = pathlib.Path(__file__).resolve().parent
OUT = 'Nepali_Tools_All_in_One.html'
FILES = {'font':'Nepali_Font_Converter_v4.html','rupees':'rupees-in-words.html','trip':'Trip_Expense_Splitter.html',
         'kharcha':'Kharcha_Tracker.html','bills':'Bills_Renewals_Tracker.html','medbox':'MedBox.html',
         'vehicle':'vehicle-tracker.html','todo':'To-Do Manager.html','units':'Engineering Unit Converter.html',
         'calendar':'final Nepali Calendar (BS_AD).html','fd':'FD_Manager_Nepal.html','agr':'Agreement Renewal Tracker.html','ins':'Insurance Policy Reminder.html'}

# Status messages: the command-line version of a toast.
def ok(m): print(f'[ok]    {m}')
def note(m): print(f'[note]  {m}')
def warn(m): print(f'[warn]  {m}')
def fail(m): sys.exit(f'[error] {m}')

if not (D/'index.html').is_file(): fail('index.html not found next to this script')
idx = (D/'index.html').read_text(encoding='utf-8')
ids = set(re.findall(r"^\s*\{\s*id\s*:\s*['\"](\w+)['\"]", idx, re.M))
if ids != set(FILES):
    fail('TOOLS in index.html and FILES in this script do not match. '
         f'Only in index.html: {sorted(ids - set(FILES)) or "none"}. '
         f'Only in FILES: {sorted(set(FILES) - ids) or "none"}.')
ok(f'{len(FILES)} tools match index.html')

hrefs = dict(re.findall(r"^\s*\{\s*id\s*:\s*['\"](\w+)['\"][^}]*?href\s*:\s*['\"]([^'\"]+)['\"]", idx, re.M))
path, missing = {}, []
for k, fn in FILES.items():
    found = next((n for n in (fn, hrefs.get(k)) if n and (D/n).is_file()), None)
    if not found: missing.append(fn + (f' (or {hrefs[k]})' if hrefs.get(k) and hrefs[k] != fn else ''))
    else:
        path[k] = found
        if found != fn: note(f'{k}: using {found} (from index.html) because {fn} was not found')
if missing: fail('Missing file(s) next to this script: ' + ', '.join(missing))

back = re.compile(r'<a class="(?:bk|back)" href="index\.html">[^<]*</a>\s*')
bundle = {}
for k, fn in path.items():
    bundle[k], n = back.subn('', (D/fn).read_text(encoding='utf-8'))
    if not n: warn(f'{fn}: no "All tools" back link found, left unchanged')

# Keep the data safe inside a <script> tag: no "</", no "<!--", no raw line separators.
js = (json.dumps(bundle, ensure_ascii=False)
      .replace('</', '<\\/').replace('<!--', '<\\!--')
      .replace('\u2028', '\\u2028').replace('\u2029', '\\u2029'))

marker = '<script>\n/* To add a new tool'
if marker not in idx:
    fail('Marker not found in index.html. A line starting "/* To add a new tool" must follow a <script> tag.')
out = idx.replace(marker, '<script>window.TOOL_HTML=' + js + ';</script>\n' + marker, 1)

try:
    with open(D/OUT, 'w', encoding='utf-8', newline='\n') as f: f.write(out)
except OSError as e:
    fail(f'Could not write {OUT}: {e}')
ok(f'Built {OUT} ({round(len(out.encode("utf-8"))/1024)} KB)')

sw = D/'sw.js'
if sw.is_file():
    m = re.search(r"const V\s*=\s*'([^']+)'", sw.read_text(encoding='utf-8'))
    note(f'Bump V in sw.js (now {m.group(1) if m else "not found"}) so installed copies pick up these changes')
else:
    warn('sw.js not found next to this script')
