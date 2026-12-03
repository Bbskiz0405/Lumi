# STATUS — 現在的狀態與下一步

> 唯一的「現在」。歷史實測與舊版細節見 LOG.md。
> 最後更新：2026-12-03（v0.5.2 欠款；Claude 供應商暫緩）

## 🚀 下一步（開工第一件事）

### ★★ 欠款功能 v0.5.2（2026-12-03 完成，check:all 全過，待使用者實機測）

- 最新 APK = `C:\Users\Brayden\Desktop\Lumi-0.5.2.apk`（37,606,074 bytes，SHA256 `E07F59806CEBADDEE9915D784306E3FFB522499E05A6A44BD19206F772D261B5`，含名字不分大小寫，aapt2 確認 versionCode 84／0.5.2；zip 已傳手機待安裝）；第一次開會把 DB 升到 **v11**（新表 `debts`）。
- 欠款對象名字**不分大小寫**：「cc」接在「CC」之後自動沿用最早的寫法（`canonicalPerson`，編輯時排除自己），彙總／分組／最近名字都以 `personKey`（小寫）合併；check-tracker 已加測。
- 實測：①首頁打「小明欠我200」「我欠小華150 晚餐」「晚餐 小明幫我付了300」「借小明500」「跟阿強借了1000」→ 回饋「已記欠款：…」，可按復原；②「小明還我200」「午餐 120」照常記帳，不會變欠款；③財務頁「欠款」區塊顯示別人欠我／我欠別人與每人淨額，點進欠款頁；④欠款頁打勾還清 → 預設同時記帳（我欠→支出可選分類，名稱用說明或「還某某」；別人欠→額外收入「某某還款」），已還分頁可「取消還清」（一併刪那筆帳）或刪除（帳保留）；⑤新增／編輯表單、人名快選、鍵盤不擋輸入框。
- 還沒做（使用者未要求）：「晚餐600我先付 跟小明小華平分」自動拆帳；打「小明還我200」自動對上未還欠款；問 Lumi 讀欠款；部分還款（目前改金額代替）。

### ★ 加入 Claude 供應商（2026-12-03 定案，尚未實作；理由與價格見 LOG 同日）

- 2026-12-03 查證：使用者是 **Google AI Plus**（非 Pro），沒有每月 Gemini API 額度（只有 Pro $10／Ultra $40–100 有）；Claude／ChatGPT 訂閱都不含 API。使用者決定先做欠款，Claude 暫緩。

- 模型：quick `claude-haiku-5-5`；chat／deep `claude-sonnet-5-5`（品質不夠再把 chat 換 `claude-opus-5-5`）。
- 改動範圍：
  1. `services/geminiService.ts`：`ApiProvider` 加 `'anthropic'`、`parseApiConfig` 接受它、`getModelForTask` 依 task 分流、新增 Claude 呼叫（官方 `@anthropic-ai/sdk`，Messages API；先確認在 React Native 可跑，SDK 必要時需 `dangerouslyAllowBrowser`）。JSON 輸出用 structured outputs（`output_config.format`）而非 prefill；檢查 `stop_reason`（`refusal`／`max_tokens`）。Haiku／Sonnet 5.5 預設 effort 分別為 medium／high，分類建議 `low`。
  2. `components/ApiSettings.tsx`、`components/finance/FinanceAdvisor.tsx` 加「Claude」選項與 Key 連結（platform.claude.com）。
  3. 速度比較／模型探測目前只限 Gemini，Claude 先不做或另加。
  4. `scripts/check-gemini.cjs` 補 Claude 路由測試，`npm.cmd run check:all` 全過。
- 使用者要先到 platform.claude.com 建 API Key 並儲值。

> ⏸ **iOS 暫緩**（使用者 2026-11-23 指示）。目前在 Windows 做優化與便利功能；Mac／iPhone 步驟保留在 A，日後恢復時照做。**開工先 `whoami` / `uname` 確認是哪台機器**（Windows `Brayden` 或 Mac），再照下面對應的段落做。

### A. 在 Mac 上把 Lumi 裝到 iPhone（目前最優先）

- 方式：**Xcode＋免費 Apple ID（Personal Team）直接安裝**，不用付 US$99。限制：App 每 **7 天**要重新從 Xcode 安裝一次；同一 Apple ID 最多 3 個側載 App。
- 步驟（細節與踩坑見 ENVIRONMENT「Mac／iOS」節）：
  1. Mac 安裝 Xcode（App Store）＋ Command Line Tools、Node 22.13+（`check:tracker` 需要 node:sqlite）、CocoaPods（`sudo gem install cocoapods` 或 `brew install cocoapods`）。
  2. `git clone` 本 repo → `npm install` → `npm run check:all` 確認在 Mac 也全過。
  3. **先決定 iOS bundle ID**（建議 `com.brayden.lumi`；寫進 `app.json` 的 `expo.ios.bundleIdentifier`）。⚠️ 只改 iOS；Android `package` 先維持 `com.anonymous.lumi`，改了會變成另一個 App、無法 `install -r` 覆蓋、舊資料要靠備份搬。
  4. `npx expo prebuild --platform ios`（產生 `ios/`）→ Xcode 開 `ios/Lumi.xcworkspace` → Signing & Capabilities 選 Personal Team。
  5. iPhone 用線接 Mac、開「開發者模式」（設定 → 隱私權與安全性 → 開發者模式），`npx expo run:ios --device --configuration Release` 或在 Xcode 選 iPhone 按 Run。
  6. iPhone「設定 → 一般 → VPN 與裝置管理」信任自己的 Apple ID。
- **預期要修的 iOS 問題**（從未在 iOS 跑過）：
  - **免費 Personal Team 不支援 Push Notifications capability**：expo-notifications 可能自動加 `aps-environment` entitlement 導致簽章失敗 → 移除該 entitlement（Lumi 只用本機通知，不需要 APNs）。先實際 build 確認是否發生。
  - 鍵盤：`KeyboardSheet` 在 iOS 用 `keyboardWillShow`，iOS 視窗不會 resize，應直接推高；實機確認不會推兩次或不足。
  - 權限文案：行事曆已有說明；通知權限在 iOS 第一次開提醒時詢問；確認 Info.plist 有需要的 usage description。
  - SafeArea／瀏海、字型、`fontWeight '300'` 在 iOS 的呈現；`Alert` 樣式不同。
  - SecureStore 存 API Key、SQLite、日曆（EventKit）、本機通知都要實測。
- **資料**：iPhone 版是全新的資料庫。要帶 Android 資料，用 App 內「資料設定 → 匯出 JSON」→ 傳到 iPhone → 匯入（backup schema 7）。

### B000. 首頁「即將到來」＋記帳確認卡可直接修改（2026-11-27，已用 zip 傳到手機，待使用者自行安裝）

- `adb -s R5GL75NTH4Y install -r C:\Users\Brayden\Desktop\Lumi-0.5.0-upcoming.apk`（37,574,562 bytes，SHA256 `7E4E4B6AE4789E55E32628835AA934BB20ADA883C2F70AAE88057AC6567E8581`；含 B00 全部）。APK 35.8 MiB 超過傳檔 30 MiB 上限，壓成 zip（20.9 MiB）再傳。
- 即將到來（`utils/upcoming.ts` 純函式＋`services/upcomingService.ts`）：首頁最近動態上方，列今天起 7 天的未完成待辦（逾期顯示在今天、紅字「逾期 N 天」）、Lumi 行程（跨日進行中顯示在今天）、手機行事曆（已連結 Lumi 的跳過）、紀念日（第 N 年）、模組推算（只列 next，± 天數只列一次）；先顯示 5 項可展開。點：待辦→任務頁、推算→模組、手機行程→系統行事曆、其他→日曆頁。
- 實測：首頁有「即將到來」，內容與日曆／待辦一致；點各項跳對頁面。
- **最新 APK = v0.5.1（versionCode 83，2026-11-30，zip 已傳手機待使用者安裝）**：`C:\Users\Brayden\Desktop\Lumi-0.5.1.apk`（37,576,898 bytes，SHA256 `26906DE0379F7475DEA98A3828BE1A069A6C520A45665739B7FC778B61E7DC65`），內容＝下面 sum 版＋版號與 App 內更新日誌 0.5.1。
- 前一版 `C:\Users\Brayden\Desktop\Lumi-0.5.0-sum.apk`（37,576,470 bytes，SHA256 `947FA3DDF1A86A0A2D81F4CFDD67231C02B138255D9C6153B33F43EBD1F495DB`；zip 在 scratchpad `Lumi-sum.zip`），含下列全部＋記帳金額加總：「晚餐100+50」→ 150（修正原本只記 50、「100 + 50」被正負號判成收入的錯）；「午餐120+飲料50」仍記兩筆；AI prompt 加加總與 +收入範例。實測：打「晚餐100+50」應記 150 支出。
- 前一版 `Lumi-0.5.0-special-days.apk`（SHA256 `E179F01D…B3B5E`，已傳 zip）＋首頁紀念日辨識放寬：特殊日子（紀念日／生日／N 週年／忌日，名稱須以此結尾）＋一個日期，順序不拘、「是」可省略，支援 11/28、2020.6.1；名稱含金額、第二個日期或「要／買／訂／禮物／蛋糕／聚餐」等計畫字眼則不當紀念日。實測：「交往紀念日 11/28」「媽媽生日 3/15」存成紀念日；「生日禮物 1200」照常記帳。
- 改動：確認卡單筆記帳可切 支出／收入、改金額、選分類（收入選固定／額外）；金額前寫 `+`／`-` 直接決定收支（「刮刮樂 +800」→ 收入，AI 判斷也會被覆蓋），多筆時每個正負號各管自己那筆，品項名不帶正負號。
- 實測：打「刮刮樂 +800」應為收入；故意打會被判錯的內容，在卡片上切收支、改金額、換分類後確認，記帳頁內容要一致。

### B00. 待辦／筆記改版（2026-11-25 已安裝到 S26 Ultra，冷啟動正常無 crash，待使用者實測）

- `adb -s R5GL75NTH4Y install -r C:\Users\Brayden\Desktop\Lumi-0.5.0-tasks-notes.apk`（37,563,566 bytes，SHA256 `2E347BFC71D25302AFA99840FBFAB7C9AB779932E3F13858095DBBD3560A108C`）。第一次開啟會把資料庫升到 v10。
- 實測：①小工具沒有按鈕、列出到期待辦，點任何地方開 App；②待辦頁分組（逾期／今天／明天／本週稍後／之後／沒有日期）；③首頁打「明天下午3點開會」→ 任務帶 11/25 15:00、30 分鐘前提醒；「早一點出門」不應被當時間；④筆記搜尋、長按置頂、標籤列是否有想法／工作／學習／生活／目標。

### B0. 0.5.0 小工具版實測（已安裝，待使用者確認各項）

- `adb -s R5GL75NTH4Y install -r C:\Users\Brayden\Desktop\Lumi-0.5.0-widget2.apk`（37,554,542 bytes，SHA256 `6E7A728D860678074145C3DB628FA5ACED86D380CCF86185C421407827416EA6`，versionCode 82；已於 2026-11-23 22:59 安裝，小工具已放上桌面並成功繪製）。
- 實測：①桌面長按 → 小工具 → 「Lumi 總覽」加到桌面，數字正確；②點「＋ 記一筆」→ 開首頁且鍵盤彈出；③記一筆後回桌面，小工具更新；④側欄「桌面小工具」調背景透明度，桌面小工具即時變化；⑤側欄「提醒」開啟、選時間（建議 22:00 以前，提醒可能延後最多 1 小時） → 允許通知；今天沒記帳時到點收到提醒、記過帳的日子不提醒、點通知開首頁；⑥問 Lumi「上次看牙醫」「這個月交通花多少」「那上個月呢」。

### B. Android 實機驗收（10/19＋10/28 改動已於 2026-11-23 通過）

- **S26 Ultra 已於 2026-11-23 裝上 10/28 版**（資料保留、冷啟動正常），待使用者依下列清單實測。如需重裝：`adb -s R5GL75NTH4Y install -r C:\Users\Brayden\Desktop\Lumi-0.4.81-20261028.apk`（36,841,610 bytes，SHA256 `FD712B192607F3AE3AB6DA92A67B234032875C94FB1AB9EF5A4C1A8559912253`，含 10/19 全部＋10/28 日曆消失修正）。⚠️ ADB 上的 `850000409002517` 是 Digital Paper，不要裝到那台。在 Mac 上要裝 Android 版需另裝 Android SDK／adb，或直接用 Windows 機。
- 驗收重點（iOS 版也用同一份清單）：
  - **記帳**：「午餐 120」應瞬間存好（不等 AI）；「貓砂 450」走 AI；「晚餐 1,050」「房租 1.2萬」「昨天 珍奶 60」「薪水 42000」「悠遊卡儲值 500」；記帳頁改某筆分類後再輸入同品項應沿用。
  - **鍵盤**：記帳新增／編輯、儲蓄目標、預算、對帳、任務、行程、工時、筆記、紀念日、模組記錄，輸入框都在鍵盤上方，收起後回原位、不推兩次。
  - **日曆不消失（10/28 修正）**：記帳／工時頁先往下捲讓日曆收起，再新增、編輯（改日期）、刪除，上方日曆與內容要正常、不出現空白。
  - **點選日期**：所有日期欄都能點選（記帳、任務、行程、紀念日、儲蓄目標、模組）。
  - **自訂模組**：快速建立「月經紀錄」→ 摘要好懂 → 記 2 筆過去日期 → 推算卡；日曆空心紫點與當日卡片、首頁提示、問 Lumi 引用推算、09:00 提醒鎖屏不顯示內容。
  - **財務分析**：月模式最上方四張卡（還好嗎／哪裡不一樣／小錢累積／每月固定支出）數字合理、資料不足說明清楚；舊區塊都還在。
  - **AI**：設定頁「比較回答速度」看 3.8／3.6／3.5 Flash-Lite 秒數與品質（使用者覺得 3.8 慢，用數據決定要不要換）。

### C. 之後（使用者還沒選）

- 財務：定期收支、記帳提醒、帳戶／支付方式、CSV 匯出、發票載具（研究結論見 LOG 2026-10-19）。
- 若 3.8 仍太慢：回答逐字顯示（streaming）。（改接 Claude 已定案，見最上方 ★。）

## 目前階段

- 版號 **0.5.2**（versionCode 84，2026-12-03 欠款；0.5.1＝83，0.5.0＝82），DB **v11**（debts）、backup schema **9**（含 debts；≤8 的舊備份匯入時 debts 為空）。依賴已對齊 SDK 55 修正版（expo 55.0.32、react-native 0.83.10）。未升版累積改動：可收合共用月曆、記帳／財務分析拆頁、存款對帳、AI 財務分類、AI 自訂追蹤模組（r2）、推算積木 v1–v3、10/19 一整批（範本／摘要／點選日期、全 App 鍵盤修正、記帳分類優化與學習、財務結論卡、3.5 Flash-Lite 與本機先判斷、事件流容錯）。
- **推算積木**：`cycle`／`duration`／`trend`，AI 只挑選、手機本機計算（`services/trackerInsightService.ts`）；日曆紫點、首頁提示、問 Lumi 引用、週期提醒。計畫 `plans/plan_20260929_tracker_insights.md`。
- **AI 模型分流**（`services/geminiService.ts`）：quick（分類／新分類建議／模組紀錄帶入）`gemini-3.5-flash-lite`＋MINIMAL；chat（問 Lumi／財務顧問／分析／月回顧）與 deep（建立模組）`gemini-3.8-flash`＋LOW。有把握的記帳本機直接存，不呼叫 AI（`canSkipAI`）。分類 12 秒、深度 65 秒最多 3 次，不跨模型備援。
- 測試：`npm run check:all`（Windows 用 `npm.cmd`）＝typecheck＋tracker 49（含欠款）＋gemini 8＋classifier（90 條＋30 條保留集＋local-first＋欠款句型）＋ask（問 Lumi 挑資料）＋UI（silent reload＋4 支 render）。
- S26 Ultra 安裝的是 `Lumi-0.5.0.apk`（2026-11-23 22:11）；10/19＋10/28 功能已實機驗收通過，0.5.0 的依賴升級與問 Lumi 挑資料待使用者實測。iOS 從未建置過（暫緩）。
- GitHub：2026-12-03 已推到 `origin/master`（含 v0.5.1 全部，至 d264f78）。本地 Android release APK 仍用 debug keystore。

## 待辦

- [ ] **加入 Claude 供應商**（見下一步 ★）。
- [ ] **網頁預覽改動去留**：asus 機上 `metro.config.js`（web 專用設定）與 `web-preview/` 未提交，決定是否保留。
- [ ] **iOS 首次建置與實機驗收**（見下一步 A）。
- [ ] **Android 實機驗收**（見下一步 B）。
- [ ] **問 Lumi 挑資料（0.5.0 已做）待實測**：問「上次看牙醫」「這個月交通花多少」「那上個月呢」看回答正確與速度。
- [ ] **OpenAI 預設模型過時**（gpt-4o-mini）：以官方頁確認現行型號再換。
- [ ] **換裝置資料遷移（上架 v1 blocker）**：JSON export/import 已完成（schema 7），剩換機實測（Android → iPhone 正好可測）；決定 v2 是否雲端同步。
- [ ] **差異化路線 A/B/D**：D 問 Lumi、A 時間軸程式碼已落地未完整驗收；**B 行為迴路偵測未動**。共用 `services/eventStreamService.ts`。
- [ ] **雙平台上架（最終目標）**：Android 正式 keystore 與 package（仍 `com.anonymous.lumi`）、iOS 正式上架需 Apple Developer Program（US$99／年）、隱私政策（需涵蓋經期等健康紀錄、推算送 AI 與通知的揭露）、BYOK 門檻。

## 已砍

- Phase 3 Dashboard、Phase 5 目標規劃器（退化為筆記標籤「目標」）。
