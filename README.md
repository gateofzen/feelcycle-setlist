# CADENCE

FEELCYCLE の楽曲がどのプログラムで使われているかを、曲名・アーティスト名・
BPM から検索する個人用ツール。手持ちの Apple Music / YouTube プレイリストを
貼り付けて一括照合することもできる。

    https://gateofzen.github.io/feelcycle-setlist/

## 構成

    index.html              検索UI（これ1枚で完結）
    matcher.js              プレイリスト照合エンジン
    manifest.webmanifest    アプリとして追加するための定義
    sw.js                   オフライン動作。VERSION がアプリの版を決める
    icon-*.png              アイコン
    robots.txt              検索エンジンからの除外

    programs.json           プログラム別セットリスト（生成物）
    songs.json              曲→プログラムの逆引き（生成物）
    remixes.json            曲→リミックス（生成物、遅延読み込み）
    soundcloud.json         手動登録したSoundCloudのお気に入り（任意）

    review.html             BPM確認用の画面（複数端末で同期）
    review-data.json        BPMの要確認リスト（生成物）
    bpm_manual.json         手で確定させたBPM
    bpm_rekordbox.json      rekordbox由来の確定BPM（xmlが無い端末でも復元可）

    tools/                  データ生成スクリプト一式
    tools/curator_export.js Apple Music から取得するConsoleスクリプト

スクリプトは `tools/` が正。ルートに同名ファイルがあっても使わない。

## 必要なもの

    python -m pip install requests librosa soundfile imageio-ffmpeg

`librosa` と `imageio-ffmpeg` は BPM推定（`estimate_bpm.py`）に要る。
入っていないと推定が丸ごと飛び、BPMが600曲ほど欠ける。PCを変えたら
真っ先にこれを入れること。

## 更新手順

Apple Music の公式プレイリストが更新されたときにこれをやる。
所要1〜2時間。大半は `estimate_bpm.py` の待ち時間。

### 1. 準備

    cd ~\Documents\feelcycle-setlist
    git pull
    Copy-Item songs.json,programs.json,remixes.json tools\ -Force
    cd tools
    Remove-Item cache_wp.json -ErrorAction SilentlyContinue

`cache_wp.json` を消すのは FEELCYCLIST の新しい記事を取り込むため。
`cache_remix.json` / `cache_itunes.json` / `cache_preview` は残す。
消すと収集をやり直すことになり、何時間も余計にかかる。

### 2. Apple Music から取得

`https://music.apple.com/jp/curator/feelcycle/1345555429` を開き、
F12 → Console に `tools/curator_export.js` の中身を貼り付けて実行。
3〜5分で `apple_programs.json` がダウンロードされる。

最後に表示される取得率を必ず確認する。

    完了 311 プログラム / 合計 3957 曲
      試聴URLあり 3957  /  appleUrlあり 3957  /  アートワークあり 3957

試聴URLが曲数の8割を大きく下回っていたら取り直す。ここが欠けると
試聴とBPM推定が丸ごと失われる（2026-10-30 に実際に起きた）。
`merge_data.py` 側に iTunes での補完を入れてあるので致命傷には
ならないが、Apple Music から直接取れた方が精度が高い。

得られた `apple_programs.json` を `tools` に置く。

### 3. 組み立て

**1行ずつ実行すること。** `estimate_bpm.py` が途中で `[y/N]` を聞いて
くるので、まとめて貼り付けると次の行を回答として飲み込み、推定が
走らないまま先へ進んでしまう（2026-11-30 に実際に起きた）。

    python merge_data.py        Apple Music × FEELCYCLIST をマージ
    python english_names.py     US ストアから英語表記を取得
    python estimate_bpm.py      BPMを転記・推定で補完（[y/N] に y、長い）
    python rekordbox_bpm.py rekordbox.xml   rekordbox の値を反映
    python bpm_apply.py --restore           手動確定とrekordboxを再適用
    python fetch_remixes.py     Deezer からリミックスを収集
    python clean_remixes.py     フィットネス系カバーを除去
    python split_data.py        リミックスを別ファイルへ切り出し
    python resolve_remixes.py   リミックスの再生先を Apple Music に解決
    python bpm_review.py        要確認リストを作る

順序が重要。`merge_data.py` は `songs.json` を作り直すので、BPM系と
リミックス系はその後。BPM系はリミックス系より前に済ませる。

`rekordbox.xml` が無い端末では `rekordbox_bpm.py` を飛ばす。
`bpm_apply.py --restore` が `bpm_rekordbox.json` から復元する。

`estimate_bpm.py` をやり直すときは、その後の `bpm_apply.py --restore`
も必ず流し直す。推定値を入れたあとに手動確定とrekordboxで上書きし直す
順序が要るため。`split_data.py` は分割済みなら何も書き換えずに終わる
ので、2回流しても安全。

### 4. 検証

`compare.py` として保存して実行する。

    import json
    import subprocess
    from collections import Counter

    def git_json(rev, path):
        out = subprocess.run(["git", "show", f"{rev}:{path}"],
                             capture_output=True)
        return json.loads(out.stdout.decode("utf-8"))

    def show(lbl, s):
        c = Counter(x.get("bpmSource") or "なし" for x in s)
        print(f"{lbl}: 曲 {len(s)}  "
              f"BPMあり {sum(1 for x in s if x.get('bpm'))}  "
              f"試聴 {sum(1 for x in s if x.get('previewUrl'))}")
        for k, v in c.most_common():
            print(f"     {k:<12}{v}")

    show("前", git_json("HEAD", "songs.json"))
    show("後", json.load(open("songs.json", encoding="utf-8")))

PowerShell の `>` は UTF-16 で書くので `git show > file` では Python が
読めない。上のように Python 側から git を呼ぶ。

2026-11-30 時点の正常値。

    曲 3618  BPMあり 3586  試聴 2867
      report      2185
      rekordbox    741
      estimated    590
      manual        70
      なし          32

見るべき点。

- 曲数・プログラム数が増えているか（減っていたら照合の失敗）
- `試聴` が曲数の8割前後あるか（少なければ手順2のやり直し）
- `report` が2000件台、`estimated` が数百件あるか
  （`なし` が大量なら `estimate_bpm.py` が走っていない）
- `rekordbox` と `manual` が前回と同じ件数残っているか
  （減っていたら曲名が変わって手動確定値が外れた）

### 5. 配置

    cd ..
    Copy-Item tools\programs.json,tools\songs.json,tools\remixes.json . -Force
    (Get-Content sw.js -Raw) -replace "VERSION = 'v\d+'", "VERSION = 'v19'" |
        Set-Content sw.js -Encoding utf8
    git add -A ; git commit -m "データ更新" ; git push

`sw.js` の `VERSION` は必ず1つ上げる。上げないとアプリとして追加済みの
端末に古いデータが配信され続ける。現在の値を確認してから書き換えること。

反映の確認はアプリのヘッダに出るバージョン表示でできる。開き直して
新しい番号になっていれば届いている。この表示は Service Worker に
問い合わせて取っているので、値の出どころは `sw.js` の `VERSION` だけ。

`review-data.json` と `review.html` は `bpm_review.py` がリポジトリ直下に
書くので、`tools` からコピーする必要はない。

## BPMの扱い

優先順位は 手動確定 > rekordbox > レッスン由来 > 転記 > 推定。

    bpmSource: "manual"      review.html で手で確定した値
               "rekordbox"   rekordbox のビートグリッド解析値
               "report"      FEELCYCLIST のレポート由来
               "linked"      同一曲の他プログラムから転記
               "estimated"   試聴音源から推定（倍取り誤りがありうる）

`bpm_manual.json` と `bpm_rekordbox.json` に記録が残るので、データを
作り直しても `bpm_apply.py --restore` で再適用できる。この2つは
リポジトリに含める。`rekordbox.xml` は18万行あるので含めない。

rekordbox の値は既存値と±2で一致する場合のみ自動確定し、食い違うものは
`bpm_rekordbox_hints.json` に記録して要確認リストへ回す。別バージョンの
音源を指している場合があるため（例: Uptown Funk の 115 と 128）。

## BPM確認アプリ

`review.html` は1000曲規模の確認作業をスマホ・PC のどちらからでも進める
ための画面。入力は端末に即保存され、GitHub の `bpm_manual.json` を介して
他の端末と同期される。タップでテンポを計測でき、SongBPM / TuneBat /
Google 検索へのリンクもある。

設定には Fine-grained personal access token（対象リポジトリをこの1つに
限定、権限は Contents: Read and write のみ）が必要。設定画面の
「設定用URLを作る」で生成したURLを他の端末で開けば設定が済む。
そのURLはトークンそのものなので取り扱いに注意。チャットやメールに
貼ったら、その時点で失効させる。

## 確認・検証用

    find_song.py        特定の曲やプログラムがどう入っているか調べる
    check_articles.py   FEELCYCLIST の記事で曲が取れないものを洗い出す
    check_pairs.py      プログラム照合の結果を一覧
    check_bpm.py        BPMの分布と充足状況
    audit_remixes.py    リミックス絞り込みで何が落ちたかを標本表示
    deezer_probe.py     Deezer の BPM 充足率を測る
    artistmatch.py      アーティスト名の照合器（単体で判定テストが走る）

検索で出てこない曲があったら `find_song.py "曲名"` から始める。
FEELCYCLIST 側の記事が解析できていない場合は `check_articles.py` が
曲数0の記事を一覧する。

## 既知の落とし穴

- `estimate_bpm.py` は `librosa` が無いと推定を丸ごと飛ばす。PCを変えたら
  `python -m pip install requests librosa soundfile imageio-ffmpeg`。
  `python estimate_bpm.py --diagnose` で復号できるか先に確かめられる。
- `estimate_bpm.py` は途中で `[y/N]` を聞く。コマンドをまとめて貼ると
  次の行が回答として食われる。1行ずつ実行すること。
- Apple 側のトラックに `previewUrl` が無いと試聴とBPM推定が欠ける。
  手順2の取得率チェックで必ず確認する。
- Apple Music の AMP API はリレーションシップ取得の `limit` 上限が 10。
  それより大きい値は 400 で蹴られる。
- FEELCYCLIST の記事は絵文字の直後に異体字セレクタ U+FE0F が入るものと
  入らないものがある（`🚲01` と `🚲️01`）。見た目に出ず `\s` にも
  一致しないので、正規表現で明示的に許容する必要がある。
- PowerShell で `python -c` に日本語とクォートを混ぜるとパースが壊れる。
  スクリプトファイルにしてから実行する。
- PowerShell の `>` は UTF-16 で書く。Python に渡すファイルは
  `Set-Content -Encoding utf8` を使う。
- Android では SoundCloud アプリが soundcloud.com 配下のリンクを
  すべて横取りし、検索語（?q=）を無視する。`intent://` でブラウザを
  指定する手も塞がれている。そのため検索語をクリップボードへ入れて
  貼り付けてもらう方式にしてある。端末設定で
  「SoundCloud → 標準で開く → 対応リンクを開く」をオフにすれば
  PC と同じくブラウザで検索結果が開く。

## データの出どころ

- プログラムとセットリスト: Apple Music の FEELCYCLE 公式キュレーター
- ペダル回転数・ハンドルポジション・動作、および Apple Music 非収録曲の
  補完: [FEELCYCLIST](https://feel.shirataki.me/)（シラタキ氏）
- リミックス情報: Deezer
- 楽曲BPM: rekordbox のビートグリッド解析値、手動確定、および推定

強度評価やレッスン解説は取り込んでいない。各プログラムから FEELCYCLIST の
該当記事へリンクしている。個人利用を前提とした構成。
