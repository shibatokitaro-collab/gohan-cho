"""people/ の中身を people.bin（11人と薬剤師）と crowd.bin（通行人）に束ねる。先頭4バイト=目次の長さ、次に目次(JSON)、残りが中身"""
import os, re, json, struct
A = os.path.join(os.path.dirname(__file__), '..'); D = os.path.join(A, 'people'); G = {'people': [], 'crowd': []}
for f in sorted(os.listdir(D)):
    if not f.endswith('.txt'): G['crowd' if re.match(r'c\d', f) else 'people'].append(f)
for k, L in G.items():
    ix, off, body = {}, 0, []
    for f in L: b = open(os.path.join(D, f), 'rb').read(); b += b'\0' * (-len(b) % 4); ix[f] = [off, len(b)]; off += len(b); body.append(b)
    j = json.dumps(ix, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(os.path.join(A, k + '.bin'), 'wb').write(struct.pack('<I', len(j)) + j + b''.join(body))
