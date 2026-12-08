<div align="center">

# T3 Gather

**團隊專屬的 2D 像素虛擬辦公室、多人農場、競技場與個人小屋。**

[English](README.md) | **繁體中文** | [技術文件（Technical README）](TECH_README.md)

<br />

<img src="apps/client/src/plugins/games/qq-farm/assets/farm-meadow-wide.webp" alt="T3 Gather 農場全景" width="100%" />

</div>

---

## 歡迎來到我們的小世界

走進 2D 像素辦公室，和同事一起走動聊天、丟火球／雪球對戰、佈置個人基地，並在工作空檔一起種菜、養牛、釣魚、互相拜訪偷菜！

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/skins/default/assets/coffee-counter.png" alt="辦公室咖啡吧" height="72" /><br />
      <b>2D 像素辦公室</b><br />
      <sub>走動入座、即時切換主題皮膚</sub>
    </td>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/games/qq-farm/assets/sunflower-mature.webp" alt="向日葵" height="72" /><br />
      <b>團隊共享農場</b><br />
      <sub>種植作物花卉、釣魚與工坊加工</sub>
    </td>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/games/qq-farm/assets/dog-awake.webp" alt="看門柴犬" height="72" /><br />
      <b>互動與看門犬</b><br />
      <sub>拜訪幫忙澆水，或偷菜躲柴犬！</sub>
    </td>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/skins/default/assets/aquarium.png" alt="辦公室水族箱" height="72" /><br />
      <b>個人基地與自訂美術</b><br />
      <sub>自由擺設房間與上傳自訂圖素</sub>
    </td>
  </tr>
</table>
</div>

---

## 裡面可以玩什麼？

### 🏢 2D 虛擬辦公室 & 南側競技場

- 在辦公室裡自由走動、坐在工位或沙發上互動，即時看見同事的位置與動作。
- 隨時切換主題皮膚：**Default**、**Dev Night** 與 **Pokémon**。
- 走進南側 **競技場（Arena）**，設定最大血量（`10–500`），用 **火球、水球、雪球** 跟同事輕鬆對戰！

<div align="center">
  <img src="apps/client/src/plugins/skins/default/assets/desk-pc.png" alt="辦公桌" height="56" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/default/assets/sofa.png" alt="沙發" height="56" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/default/assets/ping-pong.png" alt="乒乓球桌" height="64" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/pokemon/assets/pikachu.svg" alt="寶可夢主題" height="56" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/pokemon/assets/pokeball.svg" alt="傳送門" height="48" />
</div>

### 🌻 團隊共享農場（QQ Farm）

- 一起種植白蘿蔔、草莓、向日葵、雛菊、鬱金香、波斯菊、薰衣草等多種作物與花卉。
- 升級解鎖 **乳牛、貓咪、加工工坊與池塘釣魚**，收集魚種與高價裝飾。
- 拜訪同事的農場幫忙除草澆水賺經驗，或趁機偷菜（小心 **柴犬** 與 **斑點看門犬**！）。
- 連結本機 T3 後，實際專注工作時間會自動累積 **T3 兌換券**（`100 張/小時`，每日上限 `1,200 張`），可換取加速肥料與土地升級。

<div align="center">
  <img src="apps/client/src/plugins/games/qq-farm/assets/strawberry-mature.webp" alt="草莓" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/daisy-harvest.webp" alt="雛菊" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/tulip-harvest.webp" alt="鬱金香" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/lavender-harvest.webp" alt="薰衣草" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/dog-spotted-awake.webp" alt="斑點看門犬" height="64" />
</div>

### 🛋️ 個人基地（My Base）與自訂美術

- 進入 **My Base** 佈置屬於自己的 `12×8` 房間，購買、旋轉、轉售傢俱並套用自訂背景。
- 上傳個人頭像、**`256×320` 角色動作圖集**，或在藝術工坊替全辦公室更換共享裝飾（每人 `8` 格共享圖庫額度）。

### 💬 整合聊天列 + 本機 `@T3` / `@agent`

- 點擊底部聊天列輸入 `@`，即可切換對 **全體（`#general`）**、**同事私訊（1 對 1 DM）**，或選配的本機 **`@T3` / `@agent`** 提問。

---

## 想一起加皮膚、作物或小遊戲嗎？

**就算不會寫程式也可以安全參與開發！**

- **設計師、企劃與非技術同事**：請先看 [非技術同事開發指南與 Prompt 範本（英文）](docs/non-tech-guide.md)，照著範本就能讓你的 AI Agent 在安全範圍內做出新皮膚、作物或小遊戲。
- **工程師與維護者**：請看 [TECH_README.md](TECH_README.md)，內含本地 Firebase 模擬器、完整驗證測試與正式部署指南。

## 更多文件導覽

| 文件                                                                     | 說明                                                |
| ------------------------------------------------------------------------ | --------------------------------------------------- |
| [TECH_README.md](TECH_README.md)                                         | 工程開發環境、Firebase 模擬器、測試與部署指令       |
| [docs/non-tech-guide.md](docs/non-tech-guide.md)                         | 非技術同事白話限制說明與可直接複製的 AI Prompt 範本 |
| [docs/game-systems.md](docs/game-systems.md)                             | 操作說明、農場、個人基地、競技場與額度規格          |
| [docs/custom-artwork-and-actions.md](docs/custom-artwork-and-actions.md) | 自訂頭像、動作圖集與辦公室場景美術規範              |
| [docs/t3-link.md](docs/t3-link.md)                                       | 本機 T3 活躍時間同步與 `@T3` / `@agent` 問答設定    |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                             | 微核心架構、平台假設與完整目錄導覽                  |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                       | 貢獻分層權限（Tier 1/2/3）與 Pull Request 審核流程  |
