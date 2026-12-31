/* Apple Watch：iPhone の「ショートカット」を1つ作ると、時計から 近くの行きたいお店を出せる */
async function watchKey() {
  if (!LINK) return 'mihon'.padEnd(64, '0');   // 見本
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jikka-watch:' + LINK)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function openWatch() {
  const parts = [['送り先のURL', `${cfg.supabaseUrl}/functions/v1/jikka-recs`], ['apikey', cfg.supabaseKey], ['key', await watchKey()]];
  openSheet(`<div class="sheet-title"><h2>Apple Watchで使う</h2>${closeBtn}</div>
    <p>時計を押すと、いま開いている行きたいお店が、近い順に3軒出ます。選ぶと地図がひらきます。</p>
    <p class="hint">最初に1回だけ、iPhoneの「ショートカット」で準備します。</p>
    <h3>貼り付けるもの</h3><div class="w-copy">${parts.map(([t], i) => `<button type="button" data-c="${i}"><span>${t}</span><i class="ti ti-copy"></i></button>`).join('')}</div>
    <h3>作り方</h3><ol class="gm-steps">
      <li>「ショートカット」で「＋」を押し、名前を「近くの行きたい店」にする</li>
      <li><b>現在地を取得</b>を入れる</li>
      <li><b>URLの内容を取得</b>を入れ、「送り先のURL」を貼る<small>方法は POST。ヘッダに apikey を足して貼る</small><small>本文は JSON で4つ：action は「watch」、key は貼る、lat は現在地の「緯度」、lng は現在地の「経度」</small></li>
      <li><b>辞書の値を取得</b>を入れ、キーを「names」にする</li>
      <li><b>リストから選択</b>を入れる</li>
      <li><b>辞書の値を取得</b>をもう1つ入れ、キーを「urls.」に続けて「選択した項目」、辞書は3番の「URLの内容」にする</li>
      <li><b>URLを開く</b>を入れる</li>
      <li>右上の情報から「Apple Watchに表示」を入れる</li></ol>
    <p class="hint">「key」は、近くのお店を見るためだけの鍵です。これを知っていても、この帖はひらけません。家族のほかには渡さないでください。</p>`);
  $$('#sheetBody [data-c]').forEach((b) => { b.onclick = async () => { try { await navigator.clipboard.writeText(parts[b.dataset.c][1]); toast(`「${parts[b.dataset.c][0]}」をコピーしました`); } catch { toast('コピーできませんでした。もう一度押してください'); } }; });
}
