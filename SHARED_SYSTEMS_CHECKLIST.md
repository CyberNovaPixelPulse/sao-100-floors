---
ai_assisted: true
ai_role: "Codex 協助核對規範與撰寫討論稿"
human_reviewed: false
---

# 全塔共用系統接入與樓層上線驗收清單

> [RFC-0005](rfcs/0005-shared-systems-checklist.md) 討論稿 v0.1 · 待人工審閱。核對基準 [ea7b837](https://github.com/waterdolphinkiller/sao-100-floors/tree/ea7b837)。本表不新增 PR 門檻。

先選交付範圍，再逐項試玩 S01–S12，最後分開附上工程自檢與完工證據。**成功匯入、實機可用、真人驗收分開記錄。**

## 交付範圍（提議）

|階段|本次要讓玩家做到什麼|建議驗收終點|
|---|---|---|
|A 機制原型|操作一項真實機制|完成一輪、重試，標題與頁內明示原型|
|B 公開試玩|從入口探索已開放區域|進入、操作、完成展示目標、退出再進入，說明未開放範圍|
|C 完整樓層|走完主城、任務、迷宮、Boss、結算及後續解鎖|從新進度通關，重載後保留世界變化|
|D 攻略級完工|申請現行 Gold 認證|逐條符合 Gold，附完整錄影及兩位真人簽核，由維護者升格|

這四種交付範圍不取代既有五階段位。凡提交可玩 Demo 均須遵守 [CONTRIBUTING](CONTRIBUTING.md) 的併發、真實互動、實機無錯及禁止複製共用資源等紅線。依 [架構](ARCHITECTURE.md) 區分共用與單層內容，遵守 [AI 協作標記及人工審校](AI_COLLABORATION.md)。

### 分階段建議（尚未採納）

「必」為提議該階段應具備的能力，「條」為涉及才適用，「薦」為建議，「選」由展示範圍決定。此表不能減免現行要求，也不強制採用未定案的模組。

|ID 與能力|A|B|C|D|
|---|---|---|---|---|
|S01 登入|選|必|必|必|
|S02 選單與 HUD|條|必|必|必|
|S03 玩家角色|條|必|必|必|
|S04 天空與時間|條|薦|條|條|
|S05 光影|條|必|必|必|
|S06 存檔|條|條|必|必|
|S07 雙語|條|必|必|必|
|S08 操作|條|必|必|必|
|S09 音效與配樂|選|薦|必|必|
|S10 生物與 NPC|條|條|必|必|
|S11 戰鬥與 Boss|條|條|必|必|
|S12 美術與世界觀|必|必|必|必|

## 接入與試玩

**強制**依所列來源及範圍生效。**建議**指可直接評估的方案。**自訂**留給樓層。**草案**仍待決議。**待釐清**請記錄差異。下列試玩步驟為建議的取證方式。手冊指[技術手冊](TECH_STACK_AND_ENGINE_MANUAL.md)，G 指 [Gold](AINCRAD_GOLD_STANDARD.md) 對應鐵律。

|勾選項目|來源與現況|怎麼驗收|
|---|---|---|
|☐ S01 登入|G05 強制 [LINK START](docs/shared/link-start-login.js) 的 `launchLinkStartLogin`。自訂樓層標題與進場鏡頭|首次進入、重整、跨層重訪，核對 ID、出生點、登入期間輸入及完成回呼只觸發一次|
|☐ S02 UI|G05 強制光學 HUD。建議 [menu.css、menu.js](docs/shared/aincrad-ui/README.md) 的 `createMenu`。自訂任務分頁|開關選單、返回、縮放、切畫質與靜音，確認場景實際改變且不誤觸。樓層端須處理事件和保存|
|☐ S03 角色|G05 強制完整蒙皮及動作融合，46 骨為參考。建議 [town-player](docs/demos/floor-001/town-player.js)、[載入器](docs/demos/floor-001/glb-rig-loader.js) 和[模型庫](docs/shared/models/README.md)|分開驗模型載入、綁骨和實際播放。走跑停、轉向及換場景，檢查滑步、懸空、T-Pose。跨層綁骨待釐清 [#326](https://github.com/waterdolphinkiller/sao-100-floors/issues/326)|
|☐ S04 天空|[Shared Sky v0.2](docs/shared/sky/README.md) 草案。採用時沿用 AincradClock、座標與天體規則，自訂預設、雲霧及遮蔽|固定同一時刻跨層比對太陽、主光、星圖、天幕外緣。室內或第 100 層記錄適用性|
|☐ S05 光影|強制不得靜默失效，G02 要求 PBR 品質。建議 [共用管線](docs/demos/floor-001/aincrad-lighting.js)|確認實際渲染路徑，切換日夜、畫質與尺寸，比對曝光、接觸陰影、Shader 及 WebGL 錯誤|
|☐ S06 存檔|手冊 §8.1 規範 F001–099 本地 IndexedDB、[Schema v1.0](systems/save-schema.json) 與 .sao.json 匯入匯出。自訂任務旗標|完成任務、重整、換層、匯出再匯入，核對 progression、inventory、world_flags 及其他樓層資料。共用遷移 API 待釐清|
|☐ S07 雙語|手冊 §8.1 要求 UI 中英鍵值 name_zh / name_en。全文翻譯範圍待釐清|切換語言並走過提示、選單、任務、結算，檢查缺字、溢出與進度保留|
|☐ S08 操作|現行依手冊 §9。[RFC-0004](rfcs/0004-unified-desktop-input.md) 仍是草案|記錄鍵位版本與差異。實體鍵鼠走過城鎮、選單、文字輸入、戰鬥與切頁，驗焦點、滑鼠鎖定及卡鍵。列出手把與觸控實測範圍|
|☐ S09 音訊|手冊 §2 L9 要求互動後啟用。G04 要求空間聲景與動態配樂。建議 [BgmCrossfader](docs/shared/audio/README.md)，自訂樓層音樂|確認授權、首次互動、靜音及音量保存，再驗定位、衰減、跨區淡化和離場釋放|
|☐ S10 生物與 NPC|[ACL 0.1](systems/creatures/README.md) 草案，既有資料可沿用。[模型索引](assets/models/manifest.yaml)。自訂分布與刷新|分開核對資料、素材授權、動畫與行為。走訪 NPC、驗對話和任務延續。G07 要求主城至少三名具象 3D NPC|
|☐ S11 戰鬥|[核心機制](systems/CORE_MECHANICS_SPEC.md)、[戰鬥](systems/combat/README.md)、[Boss](systems/bosses/README.md)。G06 強制多階段攻略，自訂場地與機關|實玩進場、失敗、重試、轉階、通關及重載。確認動畫與判定一致、結算正確、一次性獎勵不重複|
|☐ S12 美術|強制依[美術聖經](ART_DIRECTION_BIBLE.md)及[十幕總綱](lore/STRATA_BIBLE.md)。自訂地域風貌|核對 1 單位 1 公尺、Y 向上、人物與建築尺度、接地、材質、氣候與鋼鐵結構。留近中遠景及素材來源|

### 已知差異

光影實作在基準版為 `createAincradCinemaPipeline(renderer, camera)`，回傳的 `render(scene)` 使用已捕捉的 camera。CONTRIBUTING 範例傳入 scene 和 camera，校驗腳本檔頭亦有不同描述。CI 實際只攔特定零參數寫法。請記錄比對的版本與實機結果，待維護者統一範例。

## 兩套八項分開驗

|[手冊 §12](TECH_STACK_AND_ENGINE_MANUAL.md#L597-L619) · AI 代理樓層代碼交付前逐項自檢|[Gold](AINCRAD_GOLD_STANDARD.md) · 申請攻略級完工逐項驗收|
|---|---|
|☐ E01 Inspector、編譯錯誤及棄用警告|☐ G01 角色與鏡頭碰撞、接地、地表物理|
|☐ E02 城鎮 Draw Calls <120、大型戰鬥 <150、三角形 <120 萬|☐ G02 PBR、光影與材質|
|☐ E03 色彩空間、日暮曝光與暗部|☐ G03 五感氣象、風場與玩法|
|☐ E04 移動或跳躍切頁 5 秒返回不穿模|☐ G04 空間聲景與動態配樂|
|☐ E05 360° 及建築角落剔除正常|☐ G05 人形動畫、登入及光學 HUD|
|☐ E06 掛載、釋放、重掛三輪，幾何、貼圖與 WASM 不累積|☐ G06 無魔法戰鬥、多階段 Boss 與結算|
|☐ E07 F001–099 備妥本地依賴後斷網驗完整流程|☐ G07 城鎮、NPC、3D 主線與持久場景變化|
|☐ E08 授權、零重複、超過 1 MB 新 GLB 的 Meshopt + KTX2|☐ G08 1080p 效能、零錯誤與 404、縮放觸控、錄影及真人簽核|

兩欄獨立，按原文完整要求驗收。G08 標題為 60 FPS，內文寫「≥ 45～60 FPS」，請附裝置與實測數據，待釐清判準。申請時附從登入到結算一鏡到底錄影，至少兩位真人維護者或社群測試官各自線上通關、確認無阻塞並簽核。AI 不得代簽。

## CI 與版本

- [現行工作流](.github/workflows/validate.yml) 的 [floors](scripts/validate_floors.py) 查索引、認領、樓層及部分 NPC 資料。[creatures](scripts/validate_creatures.py) 查 S10 物種格式。另有 Cardinal 同步及轉換測試。
- [demos](scripts/validate_demos.py) 查入口、HTML/JS/CSS 合計至少 120 行、指定共用檔名、特定光影誤用、掃描範圍內圖片 ≤500 KB 與 GLB ≤3 MB，部分舊檔例外。PR 併發檢查有條件執行。S01、03、05、12 僅部分靜態覆蓋。
- S01–S12 的實際遊戲行為、E 整套與 G 認證均無完整自動驗收。未測不得填 PASS。
- 建議每次記下樓層 SHA 和共用模組版本或 SHA。更新時比對變更、相依與舊存檔影響，重測受影響 ID 並保留前次證據。破壞性變更依 [RFC 更新提議](rfcs/0005-shared-systems-checklist.md) 討論遷移期。

## 可複製到 PR

```text
樓層／交付範圍／試玩入口：
樓層 SHA／共用版本／測試日期：
裝置／瀏覽器／解析度／測試者：
逐項複製下列一行，填 S01–S12、E01–E08，申請 Gold 另填 G01–G08
ID | 模組或接入位置 | PASS / FAIL / PENDING / N/A | 步驟及證據或不適用原因
CI 結果與未覆蓋項：
已知問題／與現行規範差異：
AI 協作／人工審閱狀態：
Gold 錄影／兩位真人通關簽核（申請時）：
```
