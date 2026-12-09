# ASCII VTuber

Webカメラで顔を読み取って、文字（ASCII）でできたアイドルを動かすブラウザアプリです。

- まばたき：左右の目を別々に読み取るので、ウインクもできます
- 口：開き具合6段階 × 形3種類（う・あ・い）
- 頭：傾き・向き・位置に合わせて絵全体が動きます
- 背景：グリーンバック／ブルーバックに切り替えられるので、OBSのクロマキーで配信に使えます
- `H` キーで操作パネルの表示／非表示

顔の読み取りは [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) をブラウザ内で動かしています。映像はどこにも送信されません。

## 使い方

GitHub Pages で公開したページを開いて「カメラを起動する」を押すだけです。
カメラは `https://` か `localhost` でしか使えないので、手元で試すときは:

```sh
python3 -m http.server 8000
# → http://localhost:8000 を開く
```

## ファイル

- `index.html` / `style.css` / `app.js` … アプリ本体
- `assets/avatar.json` … アイドルの文字と色（300×164マス）、目3コマ、口18コマ
- `vendor/` … MediaPipe tasks-vision 1.3.0 と face_landmarker モデル（Apache-2.0）
