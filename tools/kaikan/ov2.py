import re
s=open('ov.py').read(); s=s[:s.index('import sys\n')]
exec(s); run('base','water'); run('base','land_use'); run('base','land')
