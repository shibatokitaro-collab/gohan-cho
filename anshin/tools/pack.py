"""people/ の中身を people.json（住人と、場面にだけ出る人）と crowd.json（通行人）に束ねる。ix=目次（位置と長さ）、data=中身（base64。公開リンクでも届くようJSONにしている）"""
import os, re, json, base64
A = os.path.join(os.path.dirname(__file__), '..'); D = os.path.join(A, 'people'); G = {'people': [], 'crowd': []}
for f in sorted(os.listdir(D)):
    if not f.endswith('.txt'): G['crowd' if re.match(r'c\d', f) else 'people'].append(f)
for k, L in G.items():
    ix, off, body = {}, 0, []
    for f in L: b = open(os.path.join(D, f), 'rb').read(); b += b'\0' * (-len(b) % 4); ix[f] = [off, len(b)]; off += len(b); body.append(b)
    json.dump({'ix': ix, 'data': base64.b64encode(b''.join(body)).decode()}, open(os.path.join(A, k + '.json'), 'w'), separators=(',', ':'))
