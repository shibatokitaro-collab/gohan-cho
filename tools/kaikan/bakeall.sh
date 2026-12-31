# 1路線ずつ焼いて、配れる形にする（作業フォルダの中で実行）
H=/home/user/gohan-cho
for j in ${JOBS:-tokaido-u keiyo-u marunouchi-u chiyoda-u yurakucho-metro-u yurakucho-s yokosuka-u tohoku-u tokaido-s marunouchi-s yokosuka-s tohoku-s}; do SMP=${SMP:-48} RES=2048 nice -n 10 python3 -W ignore $H/tools/kaikan/bake.py . $H/kaikan/bake $j 2>&1 | grep --line-buffered -E "^[a-z-]+ (visible|tris|verts|done)|Error|line"; python3 $H/tools/kaikan/pack_json.py $H/kaikan/bake/$j.bin; done; echo ALL
