# CLAUDE.md — 개발/유지보수 노트

범용 광고 차단 + 영상 다운로드 버튼 크롬 확장프로그램 (Manifest V3).
사용자 문서는 [README.md](README.md), 이 파일은 개발 컨텍스트/함정 정리용.

## 파일 구조

| 파일 | world / 시점 | 역할 |
|------|--------------|------|
| `manifest.json` | — | MV3 매니페스트. action(팝업)·background·DNR 규칙 연결 |
| `background.js` | service worker | on/off 상태 관리 — DNR 룰셋 토글 + 콘텐트 스크립트 동적 등록/해제 + 툴바 아이콘/배지 |
| `dev-reload.js` | service worker (`background.js` 맨 끝 `importScripts`) | 개발용 자동 새로고침(v2.16.0). 압축해제 설치일 때만 1초마다 `DEV_WATCH` 파일 fetch→SHA-256, `storage.session` 기준값과 다르면 `chrome.runtime.reload()`. 매 확인의 storage 호출로 SW가 잠들지 않고, 30초 알람(`alarms` 권한)·onStartup·onInstalled로 다시 깨움. 사이트 탭은 자동 새로고침 안 함(F5). 파일을 추가하면 `DEV_WATCH`에도 넣는다 |
| `popup.html` / `popup.js` | 확장 페이지 | 툴바 버튼 팝업. 토글 스위치로 `storage.local.enabled` 변경 |
| `icons/` | — | 툴바 아이콘. `icon<size>.png`(켜짐, 분홍) / `icon<size>-off.png`(꺼짐, 회색) |
| `rules.json` | declarativeNetRequest | 네트워크 차단 규칙 (도메인 목록 + 정규식 + 화이트리스트) |
| `popup-guard.js` | MAIN / document_start | 팝업·팝언더 차단 + 우클릭/복사 차단 해제 |
| `downloader.js` | MAIN / document_idle / all_frames | 영상 재생 페이지에 다운로드 버튼 삽입 |
| `ebs-downloader.js` | isolated / document_idle / all_frames / ebs.co.kr | EBS VOD 저장 버튼 (chrome.downloads 경유) |
| `dl-bridge.js` | isolated / document_start / all_frames | downloader.js(MAIN)를 위한 다리 — 원본 탭 제목 전달 + chrome.downloads 저장 중계 |
| `cleaner.js` | isolated / document_end | 광고 DOM 요소·오버레이 실시간 제거 (MutationObserver) |
| `hide.css` | — | 광고 컨테이너 즉시 숨김 (cleaner.js 보조) |
| `_metadata/…/_ruleset1` | — | 크롬이 rules.json으로 자동 생성하는 인덱스 (직접 편집 X) |

## 적용 대상 사이트

- 전역: `<all_urls>` — 알려진 광고 네트워크 40여 개 도메인 차단 (rules.json id:1)
- kissjav 전용 강화: 도메인을 수시로 바꾸는 광고업체(HilltopAds 계열) 때문에
  "허용 CDN 외 모든 외부 스크립트 차단" 화이트리스트 방식 사용 (rules.json id:4)
- watchfreejavonline.co 전용 강화 (rules.json id:6): 같은 화이트리스트 방식.
  영상은 `xxembed.com` 외부 임베드 iframe이라 반드시 허용 목록에 있어야 재생됨
  (직접 열면 리퍼러 체크로 "Embeds disabled" — 반드시 사이트 안에서 재생 테스트).
  허용: watchfreejavonline.co, xxembed.com, 2471688.xyz, xxxbed.cyou, cdnjs.cloudflare.com(jQuery),
  googleapis.com, gstatic.com. 실측 광고 도메인: aboundadmirermyself.com,
  illinformed-summer.com, portalfluently.com, vivodemisrentas.net,
  diagramjawlineunhappy.com, normal-place.com, thekav.co(myexo=ExoClick 래퍼),
  whitetrafsa.com(Stripchat 위젯). 플레이어 코드에 주석 처리된
  satisfactorilybewitchgreatness.com 팝업도 선제 차단.
  임베드 iframe 안 팝언더 대비로 popup-guard에 `all_frames: true` 적용 (v2.2.0).
  s23.watchfreejavonline.co 같은 서브도메인 미러도 id:6이 자동 커버함
  (DNR `initiatorDomains`/`excludedRequestDomains`는 서브도메인 포함 매칭).
  s23 실측 추가 광고/트래커: agonizingrest.com, dtscout.com, dtscdn.com,
  mrktmtrcs.net, crwdcntrl.net(Lotame), histats.com, rmhfrtnd.com(배너 리다이렉트).
  네트워크 차단으론 못 막는 자체 삽입 텔레그램 팝업(`#tg-popup` "최신 접속 주소
  안내" 오버레이)은 cleaner.js의 `SITE_SELECTORS`로 DOM에서 제거 (v2.4.0).
  "(1) New Message!" 탭 제목 변조는 thekav.co inpage 스크립트 짓 — id:6이
  스크립트를 차단하므로 확장 설치 환경에선 발생 안 함.
  **플레이어 교체 → 영상 안 보임** (v2.16.1, s32 `/ipzz-888/`): 사이트가
  `fakeplayer` 워드프레스 플러그인으로 바뀜. 포스터를 누르면 팝업 → VAST 광고 →
  `script.fp-embed`(JSON) 안의 진짜 iframe 을 삽입한다. **클릭 전 DOM 에는 플레이어
  iframe 이 없으니** 호스트는 `.fp-embed` 에서 확인할 것. 글 60개 표본:
  `2471688.xyz` 54개, `xxxbed.cyou` 6개 — 둘 다 id:6 허용 목록에 없어 막혔었음 → 추가.
  다시 "영상이 안 보인다"면 `.fp-embed` 의 호스트가 또 바뀌었는지부터 볼 것.
  - `2471688.xyz` 는 abyss.to 플레이어(`iamcdn.net/player-v5`)의 전용 도메인.
    주소창에 직접 열면 abyss.to 로 튕김 → 사이트 안에서만 테스트 가능.
  - 이 플레이어의 팝업은 **문서에 붙이지 않은 `<a target=_blank>` 를 `.click()`** 해서
    document 클릭 리스너에 안 잡힌다 → popup-guard 가
    `HTMLAnchorElement.prototype.click` 도 감싸 같은 판정을 한다.
  - 플레이어가 첫 클릭을 팝업용으로 삼켜서 재생 버튼을 두 번 눌러야 한다
    (포스터 클릭까지 총 3번). 광고 창은 안 열린다.
  - 실측 광고: mavrtracktor.com(VAST), decafeligiblyhad.com, dsehybrid.com,
    acidic-deal.com(팝업), namebrain.org(스크립트).
- nswpedia.com 전용 강화 (rules.json id:7, v2.3.0): 같은 화이트리스트 방식.
  jQuery·폰트·이미지 전부 자체 호스팅이라 허용 목록이 단순함
  (nswpedia.com, googleapis.com, gstatic.com — 뒤 둘은 안전용).
  실측 광고 도메인: xe.diapsidbuchloe.com(로더 스크립트, Monetag/PropellerAds
  계열), node.lib-net.dev, swordermislike.qpon, gp.mulmhitch.cfd.
  `.qpon`/`.cfd` 같은 TLD를 쓰는 로테이션 광고망이라 개별 차단만으론 부족 →
  화이트리스트 필수. 구글 애널리틱스/클라우드플레어 통계도 같이 차단됨(무해).
- bestjavporn.com: **화이트리스트 방식을 쓰면 안 되는 사이트** (v2.9.2에서 철회).
  id:8 화이트리스트를 넣었더니 영상이 재생되지 않았다(확장 끄면 재생됨으로 확인).
  플레이어를 만드는 코드가 사이트 자체 JS에 없고(navigation/main/cast.js 전부
  소스 해석 로직 없음) 외부 스크립트가 런타임에 만들어 넣는 구조라, 외부
  스크립트를 통으로 막으면 플레이어가 초기화되지 않는다.
  → 도메인 개별 차단(id:1)만 사용. 아래 실측 도메인으로 광고는 충분히 제거됨.
  **`bkcdn.net`은 사이트 영상 CDN이 아니라 ExoClick 자산 호스트다** —
  `a.magsrv.com/ad-provider.js` 안에 `z6v2p9a8.bkcdn.net/images/close-icon.svg`로
  하드코딩돼 있음. 그래서 재생 페이지에 뜨는 `<video src=...bkcdn...>`는
  본편이 아니라 **광고 영상**이다. 이걸 본편으로 착각해 "재생 잘 된다"고
  오판했었음 — 다음에 검증할 때 주의.
  조사 함정: 이 사이트는 재생 버튼 클릭이 광고로 납치돼(아래) 확장 없는
  브라우저에서는 재생 상태에 도달하기 어렵다. 샌드박스 iframe
  (`allow-top-navigation` 없이)으로 상위 창 납치는 막을 수 있으나 그래도
  본편 재생은 재현하지 못했음.
- bestjavporn.com 광고 실측 (v2.9.0):
  실측 광고 도메인: alaphoid.com(주 로더 — script/pixel/XHR 전부), tapioni.com
  (adgpt.js), nomandswitch.cc, nresystems.com(픽셀), flushpersist.com(픽셀),
  javhd-trk.com(배너 클릭 타겟). 여기에 기존 차단 대상인 portalfluently,
  vivodemisrentas, whitetrafsa(`go.whitetrafsa.com/smartpop` = 팝언더),
  magsrv(ExoClick)도 같이 뜸.
  사이트 정상 리소스(건드리면 안 됨): `pornfhd.com`(썸네일 pics. / CSS cdn. /
  영상 video.), `n19s.1024cdn.sx`(관련영상 mp4), jQuery·폰트 CDN,
  `raw.githubusercontent.com`(qtranslate 언어전환 국기 이미지).
  `cdn.pornfhd.com/files/banner_300x250.html`은 사이트 자체 CDN에서 서빙되는
  광고 배너라 도메인 차단으로 못 막음 → id:9 정규식 규칙으로 별도 차단.
  theporndude.com 배너는 stylesheet로 들어와 도메인 차단 대상이 아님
  → AD_HINTS에 넣어 cleaner.js가 DOM에서 제거 (메뉴 `<li>` 3개만 지우고
  플레이어는 안 건드리는 것 확인함).
  **재생 버튼 클릭 납치** (v2.9.1에서 대응): 플레이 버튼을 누르면 재생 대신
  광고로 튄다. 확장 없는 브라우저에서 실측한 연쇄:
  1클릭 → `tesorf.com` 팝언더, 2클릭 → `grabyourluck.com` 리다이렉트 →
  `ko.stripchat.mov`로 페이지 자체가 이동. id:1에 전부 추가함.
  주의: 기존 id:5는 `stripchat.com`만 막고 있어서 `.mov` 미러는 안 걸렸음.
  `cdn.show-sb.com` / `cdn.bakestubborn.com`은 이름만 보면 영상 호스트 같지만
  경로가 `/sb/notifications/utility/...`이고 alaphoid가 `pixel/sbls`로 추적하는
  **알림 스팸 광고 위젯**이다 — 플레이어 아님. 화이트리스트로 막아도 무방.
  영상 소스는 `data-mpu`(광고 슬롯 데이터, Mid Page Unit)가 아니라 런타임에
  JS가 만들어 넣는다. 원본 HTML에는 `<video>`도 소스 URL도 없음(되는 편/안 되는
  편 모두 동일) → 재생 실패는 편별 소스 조회 실패이지 확장 탓이 아님.

- sextb.net (v2.10.0): 여기도 **화이트리스트 안 씀** — 도메인 개별 차단만.
  구조: 진짜 플레이어는 `#sextb-player` 안의 **`turboplays.click` iframe**
  (970x560). 포스터·영상은 `cdn001.imggle.net`, 샘플 영상은
  `cdn-dl.webstream.ne.jp`, 플레이어 라이브러리는 `vjs.zencdn.net`(Video.js).
  `challenges.cloudflare.com`(Turnstile)도 정상 기능 — **이 6개는 절대 막지 말 것**.
  실측 광고: `a.chnsrv.com`, `ad.twinrdengine.com`, `adplsr.com`,
  `analytics.ozlinedsp.com`, `cm.pxltag.com`, `go.marzaent.com`,
  `newshinyd.com`, `s.uuidksinc.net`, `vast.yomeno.xyz`(VAST 영상광고),
  `yetansd.com`, `pixel.onaudience.com`, `x8y8awcr.xyz`(300x250·900x250 배너
  iframe 5개 — 랜덤 도메인이라 바뀔 수 있음), `z6v2p9a8.bkcdn.net`(ExoClick 자산).
  기존 차단분도 다수: realsrv, tsyndicate, tapioni, dtscout/dtscdn, whitetrafsa,
  magsrv, histats, strpst, crwdcntrl, mrktmtrcs.
  **프리롤 광고**: 재생 버튼을 누르면 `tsvideo.saawsedge.com` 영상이
  플레이어 크기(970x560)로 덮어씌워진다(`.ts-im-video-wrapper` = tsyndicate).
  saawsedge.com 차단으로 제거됨.
  **네트워크 차단만으로 안 지워지는 것들** (v2.10.1에서 DOM 제거로 처리):
  - `section.tray`("Free Cams Sex") — 캠 광고 줄. 썸네일을 **sextb.net 자체
    도메인**에서 서빙해서 도메인 차단 불가. 정상 콘텐츠("Related JAV Movies")도
    같은 `section.tray` 클래스라 `:has(.tray-item-cams)`로 캠 항목이 든 것만 지목.
  - `ins.adsbyexoclick` / `ins[class^=eas]`(ExoClick 슬롯), `.ts-im-container`
    (tsyndicate) — 스크립트를 막아도 빈 컨테이너가 남아 자리를 차지함.
    범용이라 전역 AD_SELECTORS + hide.css 에 넣음.
  **팝언더가 iframe 안에서 열림** (v2.10.2에서 대응): 재생 버튼을 누르면 새 창
  광고가 뜨는데, 상위 페이지에서 `window.open`을 후킹해보면 **호출 0건**이다
  — 팝언더는 `turboplays.click` 플레이어 iframe 안에서 열린다. popup-guard는
  `all_frames: true`라 그 안에서도 돌지만, `location.hostname`이 플레이어
  도메인이라 `STRICT_POPUP_HOSTS`에 안 걸려 엄격 모드가 꺼져 있었다.
  → **부모 페이지가 엄격 대상이면 iframe도 물려받도록** 수정
  (iframe의 `document.referrer` = 임베드한 페이지). 리퍼러가 비는 경우를 대비해
  `turboplays.click` 자체도 목록에 추가. 앞으로 임베드 플레이어에서 팝언더가
  뜨면 이 상속 로직으로 대부분 자동 커버됨.
  위 상속만으로는 **안 막혔음** — 팝언더가 `window.open`을 직접 안 부르는
  우회 수법을 씀. v2.10.3에서 두 가지 보강:
  1. **iframe의 깨끗한 open 꺼내 쓰기** — 빈 iframe을 만든 뒤
     `iframe.contentWindow.open(...)`을 호출하면, 우리가 고정해둔 건 그 프레임의
     `window.open`뿐이라 그대로 뚫린다. → `HTMLIFrameElement.prototype`의
     `contentWindow` getter를 감싸서, 꺼내질 때마다 그 창의 `open`도 갈아끼움.
     (교차 출처는 접근 시 예외 → 무시. 그쪽은 자기 프레임의 popup-guard 담당)
  2. **합성한 `<a target="_blank">` 클릭** — 엄격 모드에서는 외부 도메인으로
     새 창을 여는 앵커 클릭도 취소 (엄격 대상 사이트 한정).
     ⚠️ **v2.11.0에서 `ev.isTrusted === false` 조건 추가** — 처음엔 조건 없이
     막았더니 **사람이 직접 누른 외부 링크까지 죽었다**. watchfreejavonline의
     "다운로드"(새 탭으로 xxembed 열기)가 이 규칙에 걸려 동작하지 않았음.
     스크립트가 합성한 클릭만 isTrusted=false 이므로 이것만 막으면 된다.
  검증: 우회 재현 코드가 차단되고, 교차 출처 iframe 접근이 예외를 안 내며,
  정상 iframe도 그대로 동작함을 브라우저에서 확인.
  **팝언더 목적지를 결국 잡아냄** (v2.10.4): `oj.bacchiccupule.qpon`.
  잡은 방법 — 확장 없는 Browser pane에서 재생 버튼을 실제로 두 번 클릭하면
  pane이 새 탭 열기를 막으면서 **목적지 도메인을 결과 노트로 알려준다**.
  (플레이어 iframe 내부는 교차 출처라 스크립트 계측이 불가능하므로 이 방법이
  사실상 유일. 플레이어 URL을 직접 열어 계측하는 것도 시도했으나 임베드가
  아니면 "LOADING..."에서 멈춰 실패)
  `.qpon`은 무작위 단어 + TLD 조합으로 도메인을 계속 바꾸는 광고망이 씀
  (nswpedia의 `swordermislike.qpon`, `gp.mulmhitch.cfd`와 같은 계열).
  개별 도메인 차단은 곧 뚫리므로 **TLD 단위로 차단**: rules.json id:10
  정규식 `^https?://[a-z0-9.-]+\.(qpon|cfd)/` (main_frame 포함 = 팝언더 창이
  열려도 내용이 안 뜸) + AD_HINTS에도 `\.(qpon|cfd)\/` 추가(창 자체를 안 열게).
  주의: 실제로 관측한 TLD만 넣을 것. `.sbs`/`.lol` 같은 걸 추측으로 넣으면
  정상 사이트를 막게 됨.
  **못 지우는 것**: 플레이어 안의 "UPGRADE V.I.P MEMBER NOW" 오버레이는
  `turboplays.click` iframe 내부(교차 출처)라 cleaner가 접근 못 함.
  cleaner는 top frame 전용이고, allFrames를 켜도 선택자를 알 수 없어 소용없음.

- yamoa58.top (v2.12.0): 도메인 개별 차단만. **플레이어는 `sendvid.com` iframe**
  (`.player` 안, 1206x600) — 절대 막지 말 것. 그 외 정상 리소스는
  `cdn.jsdelivr.net`, `fonts.googleapis.com`, 네이버 통계(`ssl.pstatic.net`,
  `wcs.pstatic.net`, `wcs.naver.com` — 광고 아님, 그대로 둠).
  실측 광고: `greentrafsa.com`(`go.`=`/api/models`·`/config`, `creative.`=위젯 자산),
  `img.doppiocdn.com`(캠 썸네일), `go.stripchat.io`(픽셀), `xmates.com`(`/checkUrl`),
  `go.reebr.com`(**`/smartpop/` = 팝언더**).
  - **`whitetrafsa` → `greentrafsa`**: 색깔만 바꾼 같은 캠 광고망. AD_HINTS를
    `whitetrafsa` 에서 **`trafsa`** 로 넓혀 다음 색깔 변형도 자동 커버.
  - **`/smartpop/` 경로**는 whitetrafsa·reebr 두 곳에서 공통으로 관측된 팝언더
    경로 → 호스트가 바뀌어도 잡도록 id:11 정규식으로 차단.
  - Stripchat 인프라는 TLD를 계속 바꾼다: `.com`(id:5) → `.mov`(v2.9.1) →
    `.io`(여기). `doppiocdn` 도 `.org`(bestjavporn) → `.com`(여기).
  - **조사 함정**: 이 사이트는 Cloudflare 봇 검사가 걸려 있어 Browser pane 에서는
    403 에 막혀 내용을 못 본다(봇 검사는 대신 풀면 안 됨).
    → 평소 쓰는 크롬(claude-in-chrome)으로 열어야 측정 가능.
  - **영상 클릭 시 팝언더** (v2.12.1): 목적지 `pagerrentablespotlight.com`,
    `sendvid.com` 플레이어 iframe 안에서 열림.
    목적지가 랜덤 단어 조합이라 매번 바뀜 → 쫓지 말고 **플레이어 호스트를
    `STRICT_POPUP_HOSTS` 에 넣는 게 정답**. 사이트 주소가 바뀌어도
    (yamoa58 → yamoaNN) 유효하고, 영상 재생은 `window.open` 을 안 써서 안전.

  - **다운로드 버튼** (v2.13.0): sendvid 임베드는 flashvars·HLS 없이
    `<video><source type="video/mp4" src="videosN.sendvid.com/…mp4?validfrom&validto&rate&hash">`
    로 직접 재생 → `downloader.js` 의 `DIRECT_HOSTS` + `getDirectInfo()` 가 처리.
    서명 쿼리가 붙은 src 를 **그대로** 써야 함(Range 요청 206 확인).
    파일명은 임베드 페이지의 `og:title`(= 원본 글 제목). 임베드 `<title>` 은
    "Sendvid - Instant video upload" 라 쓰면 안 되고, yamoa 쪽 `<title>` 도
    "yamoa 야모아" 뿐(제목은 `h1.video-info__title`)이라 og:title 이 정답.
    버튼은 sendvid iframe 안에 뜨므로(교차 출처라 부모 페이지에 못 넣음)
    iframe 안 플로팅 버튼은 **우상단**에 둔다(하단은 컨트롤 바).
    mp4 직접 재생 임베드 호스트가 더 생기면 `DIRECT_HOSTS` 에 추가.
  - **글마다 플레이어 호스트가 다름** (v2.13.1): topic/961 은 sendvid 가 아니라
    `rubyvid.com/embed-<id>.html`(→ `nuvorel.top` 로 리다이렉트, jwplayer HLS).
    이 임베드는 `<title>`·og:title 이 **비어 있고**, iframe 리퍼러도 출처
    (`https://yamoa58.top/`)만 와서 슬러그도 없다 → 파일명이 `<id>_<id>.ts` 가 됨.
    → **부모 → iframe 제목 전달**: downloader.js 는 all_frames 라 부모 글 페이지에서도
    돈다. iframe 이 `postMessage({"mj-title-ask":1})` 로 물으면 부모가
    `ownPageTitle()`(og:title → h1 → 쓸 만한 <title>)를 답한다. yamoa 는
    `h1.video-info__title`. 중첩 iframe 은 물려받은 제목을 다시 넘겨줌.
    부모가 준 제목일 때는 멀티파트용 `_<embedId>` 꼬리표를 안 붙인다.
    검증: 두 프레임을 흉내 낸 node 하네스로 실제 downloader.js 를 돌려 확인.
  - **iframe 에서는 부모 제목 > 원본 탭 제목** (v2.13.2): topic/892 가
    `yamoa 야모아_<id>.ts` 로 저장됨. yamoa 목록 탭에서 글을 열면 그 글 탭의
    `openerTabId` 가 목록 탭이라 `openerTitle()` = "yamoa 야모아"(사이트 이름)가
    부모 제목을 이겨버렸다. iframe 안에서 "탭을 연 탭"은 글 이전 페이지일 뿐 →
    `parentTitle` 을 최우선으로. openerTitle 은 임베드가 **최상위 탭**으로 열린
    경우(watchfreejav → xxembed 새 탭)를 위한 것.

- egguniverse.com (잉글리시에그 프리뷰 플레이리스트, v2.14.0): 광고 사이트 아님 —
  다운로드 버튼만. `/preview-playlist/<id>` 에서 영상 항목을 누르면
  `<video src="customer-….cloudflarestream.com/<토큰>/manifest/video.m3u8">` 로
  **브라우저가 HLS 를 직접 재생**한다(jwplayer·hls.js 없음, 클릭 전엔 video 없음).
  → `getNativeHlsInfo()`: http(s) `.m3u8` src 를 가진 `<video>` 가 있으면 버튼.
  - **영상·소리가 분리된 HLS**: 마스터에 `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="group_audio"`
    가 있고 variant 는 영상만 담는다. 기존처럼 영상 세그먼트만 이어 붙이면 **무음**.
    → `resolveMediaPlaylist()` 가 고른 variant 의 `AUDIO` 그룹 주소도 돌려주고,
    둘 다 fMP4(`#EXT-X-MAP`)면 `muxFmp4()` 로 한 MP4 로 합친다.
  - **muxFmp4 원리**: init 은 각각 트랙 1개(tkhd id=1). 오디오 tkhd/trex/tfhd 의
    track_ID 만 2로 바꾸고 두 trak 을 moov 하나에 넣는다. tfhd flags 0x20038
    (default-base-is-moof)라 trun 오프셋이 각 moof 기준 → moof+mdat 쌍을 **그대로**
    번갈아 붙이면 된다. styp/sidx 는 버림, mfhd 번호는 다시 매김.
    두 init 의 mvhd timescale(1000)이 같아 elst 재계산 불필요(다르면 손봐야 함).
  - Cloudflare Stream `/downloads/default.mp4` 는 403(소유자가 MP4 다운로드 꺼둠).
    `/manifest/video.mpd`(DASH)는 열려 있으나 안 씀.
  - 토큰에 `geoip.country` 규칙이 있어 국내 IP 에서만 재생됨. 토큰 만료 ~2시간.
  - 파일명: `[class*=playerTitle]`(= h1, 재생 중인 영상 제목). `og:title` 은
    "프리뷰 플레이리스트 | 잉글리시에그" 고정이라 쓰면 안 됨.
  - 검증: 실제 `buildHls()` 를 node 로 돌려 받은 파일을 ffprobe — 720p h264 +
    aac, 1:44(페이지 표기와 일치), 전체 디코드 오류 없음, 음량 정상(-17.6 dB),
    60초 지점 프레임 정상. 버튼은 제목 바로 아래, 가림 없음.
  - 분리 오디오가 TS 형식이면 합치지 못하고 "분리 오디오(TS) 미지원" 오류를 낸다.
  - **영상 여러 개 페이지** (v2.14.1): `/free-trial/mini-song-book?ep=…` 는 한 곡에
    영상 3개(Animation/Sitcom/Chant). 버튼이 `#mj-download-btn` 하나뿐이라
    첫 영상만 받을 수 있었다. 게다가 **재생 전엔 `<video>` src 가 비어 있고**,
    "○○ 영상 재생" 버튼을 누르는 순간 `POST api.egguniverse.com/api/v1/cloudflare/generate/free`
    로 그 영상 하나의 토큰을 받아 넣는다(HTML·Next 데이터에 주소 없음).
    → 네이티브 HLS 는 `ensureNativeHlsButtons()` 가 **영상마다** 버튼
    (`.mj-download-btn-hls`)을 영상 블록(`.videoContent` = 재생버튼+플레이어를
    감싼 요소) 바로 뒤에 단다. 재생 전 영상은(`NATIVE_HLS_PENDING_HOSTS` 한정)
    버튼을 누르면 사이트 재생 버튼을 대신 눌러 src 가 생길 때까지(최대 15초)
    기다린 뒤 받는다. 사이트 API 를 직접 부르지 않으므로 API 가 바뀌어도 안전.
    파일명 `<songTitle> - <videoCategory>.mp4` (예: "Dunk! Dunk! Dunk! - Sitcom.mp4").
    단일 버튼 경로(`ensureButton`)에서는 네이티브 HLS 를 뺐다(중복 방지).
  - 검증 방법(확장 재로드 없이 새 코드 주입): 스크래치 폴더에서 CORS 헤더를 붙인
    `http.server` 를 127.0.0.1 에 띄우고, 페이지에서 `fetch('http://127.0.0.1:8765/downloader.js')`
    → `(0,eval)(code)`. 실제 저장은 `HTMLAnchorElement.prototype.click` 을 가로채
    blob 이름·크기만 기록(사용자 다운로드 폴더에 파일을 만들지 않게).
    설치된 옛 버전도 같이 돌아서 화면에 옛 버튼이 겹쳐 보일 수 있음에 주의.

- nightyd2.top (`/v/<id>`, v2.15.0): 다운로드 버튼만. **hls.js(MSE)** 로 재생해서
  `<video src="blob:…">` 라 주소가 안 보인다. 페이지가 `var hls = new Hls()` 로
  **전역**에 인스턴스를 두므로 `hlsJsSrc()` 가 window 전역을 훑어
  `loadSource` 함수가 있고 `media === video` 인 객체의 `.url`(원본 m3u8)을 쓴다.
  → `nativeHlsSrc()` 가 blob: 일 때 이걸 부르므로 기존 영상별 버튼 경로를 그대로 탄다.
  `window.Hls` 가 없는 사이트(유튜브 등 blob 영상)는 아예 안 훑는다.
  인스턴스를 지역 변수에 숨긴 사이트는 못 찾음(버튼이 안 뜰 뿐 무해).
  - 스트림: `proxy.yadongcloud.top/…/index.m3u8` 단일 미디어 플레이리스트,
    fMP4(`index_init.mp4` + `indexNNN.m4s`), 소리 포함(init 에 mp4a) → 이어 붙이면 mp4.
  - 파일명 함정: **첫 `h1` 이 숨겨진 SEO 키워드 덩어리**(`h1.hidden`, "제목 한국야동,
    일본야동,…"). → `nativeHlsFilename()` 이 **화면에 보이는**(`getClientRects().length`)
    제목 요소만 고르게 바꿈. 진짜 제목은 두 번째 h1.
  - 검증 함정: https 페이지에서 `fetch('http://127.0.0.1:8765/…')` 로 새 코드를 넣던
    방법이 이번엔 **멈춤**(크롬 로컬 네트워크 접근 제한으로 보임 — 요청이 안 끝남,
    javascript_tool 45초 타임아웃). 바뀐 함수만 javascript_tool 로 직접 넣어 확인함.
    로컬 서버는 `ThreadingHTTPServer` 로 띄울 것(단일 스레드는 연결 하나에 묶임).
  - 검증: 주소 감지 0.8ms, 파일명 "여간부 임중사님과.mp4", 세그먼트 47개 수신.
    같은 순서로 이어 붙인 파일을 ffprobe — 1080p h264 + aac, 3:04.7(페이지와 일치),
    전체 디코드 오류 없음.

  - **글마다 플레이어 방식이 다름** (v2.15.1, `/v/28909`): hls.js 가 아니라
    `<iframe src="/hls/playlist?id=<id>">` — 플레이리스트 주소를 iframe 으로 바로 열어
    크롬이 **미디어 문서**(`document.contentType` = `application/vnd.apple.mpegurl`,
    body 에 `<video><source>` 하나)로 직접 재생한다. 주소에 `.m3u8` 이 없어 감지 실패했었음.
    → `isMediaDoc` 이면 video 의 http(s) 주소를 HLS 로 인정, 버튼은 iframe 안 우상단에
    띄움(styleFloating). 미디어 문서는 `<title>` 이 비어 있어 부모 글 제목(postMessage)을
    우선 사용. 부모의 `ownPageTitle()` 도 숨김 h1 을 건너뛰게 `visibleTitleEl()` 로 바꿈
    (이 사이트 og:title 은 `property` 가 아니라 `name` 속성이라 안 잡힘 → h1 이 쓰임).
    - **플레이리스트 1회용**: 글 조회 1번에 플레이리스트를 한 번만 준다. 이미 받아 간
      뒤에 다시 요청하면(fetch·iframe 모두) **글 페이지 HTML 로 리다이렉트**된다.
      글 페이지를 한 번 다시 조회하면 다시 열림 → `fetchPlaylist()` 가 응답이 `#EXTM3U`
      가 아니면 글 페이지(iframe 이면 `document.referrer`)를 조회하고 1회 재시도.
      (node 에서는 소모가 재현 안 됨 — 브라우저 세션 기준인 듯)
    - **AES-128 암호화**: `#EXT-X-KEY:METHOD=AES-128,URI="http://nightyd2.top/hls/key/<id>"`.
      `parseMediaPlaylist()` 가 세그먼트별 키(`keys[i]`)를 돌려주고 `decryptSegs()` 가
      WebCrypto AES-CBC 로 푼다(IV 없으면 media sequence 번호). **키 주소가 http 라
      https 페이지에서 혼합 콘텐츠로 막히므로 https 로 올려서** 받는다. SAMPLE-AES 는 미지원.
    - 세그먼트는 `yd-r2.com/<id>/<랜덤>.dat|.xyz|.bin` (확장자 위장, 내용은 TS, CORS 허용)
      → `.ts` 로 저장.
    - 검증: 실제 downloader.js 를 node 하네스(`window.__t` 로 내부 함수 노출, 쿠키 저장
      fetch)로 돌려 52개 세그먼트 복호화 → 234MB .ts, TS 동기 바이트 확인, ffprobe
      h264 604x1080 + aac 5:11(플레이어 311.2초와 일치), 전체 디코드 오류 없음.
      브라우저 iframe 안에서 재조회 후 플레이리스트 재획득·키 16바이트·리퍼러=글 주소·
      버튼 가림 없음 확인.

### 확장이 깔린 채로 팝언더 목적지를 알아내는 법 (v2.12.1에서 확립)

확장을 끌 수 없거나(봇 검사로 Browser pane 접근 불가) 팝언더가 교차 출처
iframe 안에서 열릴 때 쓰는 방법:

1. 플레이어 iframe 의 `src` 를 얻어 **그 주소를 최상위 탭으로 직접 연다**
   (sendvid 는 리퍼러 검사가 없어 바로 열림. turboplays 는 막혀서 실패했었음).
2. 그 페이지에서 `window.open = 기록함수` 를 **대입**한다.
   popup-guard 의 setter 가 이걸 `siteOpen` 으로 보관하고, **차단 대상이 아닌
   주소일 때 그 함수로 위임**하므로 통과하는 팝언더 주소가 그대로 찍힌다.
   (가드가 `configurable:false` 라 `defineProperty` 재후킹은 "Cannot redefine
   property: open" 으로 실패한다 — 반드시 대입을 쓸 것)
3. 영상을 실제 클릭 → `window.__caught` 확인.

## on/off 스위치 (v2.7.0)

툴바 버튼 → 토글 스위치. 상태는 `chrome.storage.local.enabled` (없으면 켜짐).
`background.js`가 `storage.onChanged`를 보고 세 가지를 한꺼번에 전환:

1. DNR 룰셋 — `updateEnabledRulesets({enable|disableRulesetIds: ["ad-domains"]})`
2. 콘텐트 스크립트 — `scripting.register/unregisterContentScripts`
3. 툴바 아이콘/배지 — 꺼짐이면 회색 아이콘 + "OFF" 배지

**콘텐트 스크립트를 매니페스트에서 빼고 동적 등록으로 바꾼 이유**:
popup-guard/downloader는 `world: "MAIN"`이라 `chrome.storage`를 못 읽는다
(페이지의 window에서 돌기 때문). 즉 "일단 실행된 뒤 플래그 보고 중단"이
불가능해서, 꺼짐 상태에서는 아예 등록을 해제하는 방식을 씀.
→ 그래서 `manifest.json`에 `content_scripts` 항목이 없다. 스크립트를
추가·수정할 때는 `background.js`의 `CONTENT_SCRIPTS` 배열을 고쳐야 한다.
동적 등록에는 `host_permissions: ["<all_urls>"]`가 필요함(매니페스트 정적
등록과 달리 호스트 권한이 요구됨).

함정:
- 등록은 `persistAcrossSessions: true`(기본값)라 브라우저를 재시작해도 남아있음.
  같은 id를 두 번 등록하면 에러 → `getRegisteredContentScripts`로 확인 후
  없는 것만 등록. onInstalled/onStartup/최초 실행이 겹칠 수 있어 `queue`
  프라미스 체인으로 순차 처리함.
- **정의를 고쳐도 반영이 안 되는 함정** — 위 "없는 것만 등록" 때문에,
  `CONTENT_SCRIPTS`의 `allFrames`/`matches` 등을 수정해도 같은 id가 이미
  등록돼 있으면 그냥 넘어가서 옛 설정이 계속 남는다. 확장을 새로고침해도
  마찬가지. → `onInstalled`에서 `resetAndSyncNow()`로 전부 해제 후 재등록함.
- `queue` 안에서 도는 함수가 다시 `applyState()`를 부르면 자기 뒤에 붙은
  작업을 기다리게 되어 **교착**이 생긴다. 그래서 큐를 거치지 않는
  `applyStateNow()`를 따로 두고 리셋 경로는 이쪽을 쓴다.
- 서비스 워커가 깨어날 때마다 `sync()`를 호출해 상태를 맞춤(자가 복구).
- DNR 룰셋 on/off는 새로고침 없이 즉시 반영되지만 콘텐트 스크립트는 다음
  페이지 로드부터 적용됨 → 팝업이 토글 후 현재 탭을 자동 새로고침함.

## EBS VOD 저장 (v2.8.0)

`anikids.ebs.co.kr` 등 EBS VOD 재생 페이지(`/vodCommon/show?...`)에
"⬇ 영상 저장" 플로팅 버튼을 띄운다.

**다른 사이트와 방식이 다른 이유** — 영상 CDN(`wstrotu.ebs.co.kr`)이 CORS
헤더를 주지 않아서 페이지 안에서 `fetch`가 실패한다(`Failed to fetch`).
파일 호스트가 페이지와 다른 도메인이라 `<a download>`의 download 속성도
무시됨. → 주소만 백그라운드로 넘겨 `chrome.downloads.download()`가 브라우저
차원에서 받게 함 (CORS와 무관하고 CloudFront 서명 주소도 그대로 유효).
그래서 이 스크립트만 **isolated world**(chrome.runtime 필요)이고,
매니페스트에 `downloads` 권한이 추가됨.

- 화질: 페이지 HTML에 `500k/1m/2m/5m` 서명 주소가 전부 들어있음. 플레이어는
  보통 2m로 재생하지만 버튼은 **5m(최고화질)** 을 고름. 서명이 경로마다
  따로라서 URL의 화질 부분만 바꿔치기하면 서명이 깨짐 — 반드시 페이지에
  들어있는 주소를 그대로 써야 함.
- 파일명: `.mpv-title-layout` 요소 (예: "한글용사 아이야 1화 아이야.mp4").
- **플레이어가 iframe 안에 뜬다** — 프로그램 상세 페이지
  (`/anikids/program/show/<id>`)에서 "바로보기"를 누르면 페이지 이동이 아니라
  같은 탭에 `/vodCommon/show` iframe이 덮인다. 그래서 `allFrames: true`가
  필수. (주소창에 `/vodCommon/show?...`를 직접 열면 top frame이라 없어도 됨 —
  이것만 보고 되는 줄 알았다가 놓쳤던 부분)
- 전체화면일 때는 fullscreen 요소와 그 자손만 렌더링되므로 body에 붙인
  fixed 버튼이 안 보임 → `fullscreenchange`마다 버튼을 옮겨 붙임.
- **구독 콘텐츠는 못 받음** — 유료 구독이 필요한 편(페파 피그, 고고다이노 등)은
  로그인해도 서버가 `end=60`이 붙은 60초 맛보기만 내려준다. 받아도 60초짜리라
  버튼이 `end=` 파라미터를 감지하면 저장을 막고 안내만 띄움.
  EBS 자체 제작물(한글용사 아이야 등)은 로그인만으로 전체가 재생됨(실측 13:07).

## 다운로드 파일명 (v2.11.0)

**증상**: 파일명이 영상 제목이 아니라 서버가 주는 이름으로 저장됨 (kissjav).

**원인 1 — 교차 출처 제한**: 영상 파일이 페이지와 다른 도메인에 있으면
(kissjav → `cdnhop.com`) 브라우저가 `<a download>`의 **파일명 지정을 무시**한다.
파일명은 서버의 `Content-Disposition`/URL을 따라간다. 같은 출처일 때만 적용됨.
→ `chrome.downloads.download()` 로 받으면 이 제한이 없다. 그런데 downloader.js는
MAIN world(flashvars 접근 때문)라 `chrome.*` 를 못 쓴다 →
`dl-bridge.js`(isolated)가 중계: MAIN이 `mj-download-request` CustomEvent를
쏘면 다리가 백그라운드로 넘기고 `mj-download-result`로 결과를 돌려준다.
다리가 없거나 2.5초 내 응답이 없으면 기존 `<a download>` 방식으로 폴백.

**원인 2 — 쓸 만한 제목이 없음**: 임베드 플레이어 페이지의 `<title>`은
"Embed"거나 주소 그 자체라 파일명으로 못 쓴다. 진짜 제목은 **그 탭을 연 원본 글
페이지**에 있는데 교차 출처라 페이지 스크립트로는 못 읽는다.
→ 백그라운드가 `sender.tab.openerTabId` 의 탭 제목을 읽어(`host_permissions`로
가능, 별도 권한 불필요) 다리가 `documentElement.dataset.mjOpenerTitle` 에 심어준다.

제목 우선순위: `flashvars.video_title` → 쓸 만한 `document.title` →
원본 탭 제목 → 주소 슬러그 → "video".
- `usefulDocTitle()`이 "Embed/Player/Video" 같은 일반명사, 4자 미만, 주소 형태를
  걸러낸다. **이 필터가 없으면 "Embed"가 진짜 제목을 밀어낸다** (단위 테스트로 발견).
- `trimSiteName()`은 "영상 제목 - 사이트 이름"에서 앞부분만 취함.
  앞 조각이 3자 미만이면 잘못 자른 것으로 보고 원본 유지.

## 핵심 함정 (실제로 겪은 것)

0. **`window.open` 을 writable:false 로 고정하면 정상 사이트가 통째로 죽는다**
   (v2.11.1에서 수정. 증상: 트립비토즈 등에서 화면에
   "Application error: a client-side exception has occurred" 만 뜸)
   - 원인: 자기 코드에서 `window.open = ...` 하는 사이트(Next.js/React 번들 등)가
     흔한데, 번들 코드는 strict mode 라 **읽기 전용 속성 대입이 TypeError**가 된다.
     그 예외가 렌더링 중에 터지면 앱 전체가 크래시한다.
     콘솔 신호: `Cannot assign to read only property 'open' of object '#<Window>'`
   - **광고 차단 규칙과 무관하게** 모든 사이트에 영향 → 네트워크 규칙만 뒤지면
     원인을 못 찾는다. 사이트가 쓰는 호스트가 차단 목록에 하나도 없는데 안 되면
     콘텐트 스크립트를 의심하고 **확장이 켜진 크롬에서 콘솔을 직접 볼 것**.
   - 수정: 값 고정 대신 **접근자(getter/setter)** 로 둔다. getter 는 항상 가드된
     함수를 돌려주고(보호 유지), setter 는 대입을 조용히 받아 `siteOpen` 에
     보관만 한다(예외 없음). 차단 대상이 아닌 주소만 그 사이트 래퍼로 넘긴다.
   - 교훈: 전역 객체를 **동결/고정하는 방어는 사이트를 깨뜨린다.** 가로채되
     던지지 말 것.
   - **후속 함정 — 무한 재귀** (v2.13.3, 쿠팡 Wing `vendor-inventory/formV2`에서
     `Uncaught RangeError: Maximum call stack size exceeded` @ popup-guard.js):
     사이트가 `const o = window.open; window.open = (...a) => o(...a)` 로 감싸면
     o 는 우리 guardedOpen 이라 guardedOpen → siteOpen(래퍼) → o → siteOpen → …
     서로 부르며 끝없이 돈다(하네스로 1회 호출에 래퍼 3,463번 실행 재현).
     try/catch 가 일부를 삼켜서 **같은 팝업이 두 번 열리는** 증상도 있었음.
     → `inSiteOpen` 플래그로 재진입 시 사이트 래퍼를 건너뛰고 realOpen 으로 연다
     (`siteOpen === guardedOpen` 대입도 무시). 다른 프레임의 guardedOpen 끼리
     서로 물리는 경우도 한 번 왕복 후 끝난다.

0-1. **사이트(React)가 관리하는 노드를 지우면 앱이 멈춘다** (v2.14.2, 쿠팡 카테고리
   목록 `www.coupang.com/np/categories/<id>?page=N`). 증상: 페이지 번호를 누르면
   주소만 바뀌고 상품 목록이 빈 채로 남음 → 새로고침해야 보임. 콘솔에
   `NotFoundError: Failed to execute 'removeChild' on 'Node'` (React 내부).
   - 원인: 쿠팡이 페이지 전환 중 body 에 전체 화면 로딩 레이어
     (`div.fw-fixed.fw-z-[200000]`, 바깥은 투명, 안에 배경·스피너 div)를 띄우는데
     `cleaner.js` 의 `removeOverlays()`(투명·전체화면·텍스트 없음 = 클릭 함정)
     조건에 걸려 **삽입되자마자 같은 ms 에 삭제**됐다. 나중에 React 가 그 노드를
     치우려다 예외 → 렌더링 중단.
   - 찾은 법: 페이지에 MutationObserver 를 걸어 body 직계 추가/삭제를 기록하고
     페이지 넘김 → 같은 시각에 추가·삭제된 로딩 div 발견. 확장 없는 Browser pane
     에서는 같은 클릭으로 60개 상품이 정상 표시되고 오류 없음을 대조 확인.
     (원본 HTML 에 규칙을 대입해 보는 것만으론 못 찾음 — 클라이언트가 만드는 노드)
   - 수정: ① 자식 요소가 **하나도 없는** 레이어만 대상(로딩·모달은 자식이 있음)
     ② 지우지 않고 **숨김**(`display:none !important; pointer-events:none`).
   - 교훈: 함정 0(전역 객체 고정)과 같은 뿌리 — **사이트 DOM 을 지우지 말고
     무력화할 것.** `removeAds()` 는 아직 remove 를 쓰는데, 광고 노드는 보통
     사이트 앱이 관리하지 않아 괜찮았다. 같은 증상이 광고 셀렉터 쪽에서 나면
     거기도 숨김으로 바꿀 것.

0-2. **범용 광고 선택자가 정상 웹앱의 본문을 지운다** (v2.15.2, Gmail). 증상: 메일을
   열면 제목만 있고 보낸 사람·본문이 통째로 빈다. 콘솔 오류 없음.
   - 원인: Gmail 메일 컨테이너 클래스가 **`adn ads`** — `cleaner.js` AD_SELECTORS 와
     `hide.css` 의 `.ads` 에 걸려 숨김 + 삭제됐다.
   - 찾은 법: 확장 켠 크롬에서 MutationObserver 로 `.adn/.a3s` 가 든 노드의 삭제를
     기록 → `DIV.adn ads` 삭제 포착. 같은 페이지에 `class="adn ads"` div 를 만들면
     hide.css 로 `display:none` + 0.5초 안에 삭제됨을 재현.
   - 수정: `background.js` 의 cleaner 등록에 `excludeMatches`(mail/docs/drive/
     calendar/keep.google.com) — 광고 없는 웹앱엔 cleaner·hide.css 자체를 안 넣는다.
     `.ads` 선택자는 광고 사이트에서 실제로 쓰여 남겨 둠. 다른 웹앱에서 같은 증상이
     나면 그 호스트를 `excludeMatches` 에 추가할 것.
   - 등록 정의 변경은 확장 새로고침 시 `onInstalled` → `resetAndSyncNow()` 로 반영됨.

1. **광고 도메인이 매 접속마다 바뀜** — kissjav의 광고는 `coverdistilltile.com`,
   `qfanakacp.in`, `alfalfaemployeeresource.com` 처럼 랜덤 영단어 도메인을 씀.
   개별 도메인 추가로는 못 막아서 → `initiatorDomains` 화이트리스트 규칙(id:4)으로
   kissjav에서 나가는 외부 스크립트를 CDN(`cdnhop.com`) 빼고 전부 차단.
   허용 목록: kissjav.li/com, cdnhop.com, googleapis.com, gstatic.com.

2. **다운로드 버튼이 영상에 가려졌었음** — `.player-wrap` 안에 버튼을 넣으니
   그 위에 그려지는 영상 캔버스에 완전히 가려짐. `getBoundingClientRect`는
   "크기 있음=보임"으로 나오지만 실제론 안 보임. → `document.elementFromPoint`로
   **가림(occlusion) 검사**를 하고, 가려지면 다음 후보 위치로 넘어가도록 함.
   최종 배치 위치: 영상 아래 액션 버튼 행(`.btn-holder` 중 "Video Details" 텍스트
   포함한 것 — 같은 클래스가 상단 메뉴에도 있어서 텍스트로 구분).

3. **flashvars는 MAIN world에만 있음** — 영상 실제 URL은 페이지의
   `window.flashvars.video_url`에 있음. isolated content script에선 접근 불가라
   downloader.js는 반드시 `world: "MAIN"`. 정상 로드 시 document_idle 시점에
   이미 존재하며 재생 클릭 불필요.

## 브라우저로 검증하는 법 (claude-in-chrome MCP)

확장을 이 환경에 로드할 수 없으므로, 실제 크롬 탭에서 스크립트를 주입해 검증함:

- `read_network_requests` — 광고 요청 도메인 실측 (툴 호출 후 페이지 새로고침해야
  기록됨). kissjav은 가끔 `ERR_EMPTY_RESPONSE`를 주니 로드 성공 여부부터 확인.
- `javascript_tool` — `window.flashvars` 존재 확인, downloader.js 코드 그대로
  주입해 버튼 생성·가시성(`elementFromPoint`로 가림 여부)·위치 확인.
- `computer` screenshot — 버튼이 시각적으로 보이는지 최종 확인 (좌표만 믿으면 안 됨,
  함정 2 참고).

테스트용 영상 URL 예: `https://kissjav.li/video/794694/...`

## 새 광고/사이트 대응

- 새 광고 도메인: `rules.json` id:1의 `requestDomains`에 추가 +
  `popup-guard.js`/`cleaner.js`의 `AD_HINTS` 정규식에 키워드 추가.
- 도메인을 계속 바꾸는 악질 사이트: `rules.json`의 id:4 규칙을 복사해 새 규칙으로
  만들고 `initiatorDomains`에 사이트, `excludedRequestDomains`에 그 사이트가
  정상 동작에 쓰는 CDN을 기입. + `popup-guard.js`의 `STRICT_POPUP_HOSTS`에 추가.
  **단 화이트리스트는 만능이 아님** — 플레이어를 외부 스크립트가 만들어 넣는
  사이트(bestjavporn)에서는 재생이 깨진다. 재생 경로를 먼저 실측하고 고를 것.
- 재생 버튼을 누르면 새 창 광고가 뜨는데 상위 페이지 `window.open` 후킹에
  안 잡히면 → 팝언더가 **플레이어 iframe 안에서** 열리는 것.
  `STRICT_POPUP_HOSTS`에 사이트를 넣어도 iframe 안에서는 hostname이 달라
  안 걸리므로, 부모 상속 로직(`document.referrer`)이 처리한다. 리퍼러가 비면
  플레이어 호스트 자체를 목록에 추가.
- 다운로드 버튼이 안 뜨는 새 사이트: 플레이어가 `window.flashvars`를 쓰는
  KVS 계열인지 확인. 버튼 삽입 위치는 `downloader.js`의 `placeButton` 후보 배열에
  해당 사이트의 액션 행 선택자를 추가.
- 사이트가 HTML에 직접 심는 오버레이/공지 팝업 (외부 요청이 없어 DNR로 못 막는
  것): `cleaner.js`의 `SITE_SELECTORS`에 도메인 → 선택자 항목 추가.
- mp4 없이 HLS(m3u8) 스트리밍만 주는 임베드 호스트 (xxembed, guccihide 등):
  `downloader.js`의 `HLS_HOSTS`에 도메인 추가. jwplayer 소스에서 m3u8을 얻어
  최고 화질 variant의 세그먼트를 fetch로 전부 받아(플레이어와 같은 경로라
  CORS 허용됨) 하나의 .ts로 합쳐 저장. AES-128 암호화 스트림은 복호화해서 저장(v2.15.1).
  fMP4(`#EXT-X-MAP`) 스트림은 .mp4 로 저장하고, 오디오가 별도 트랙이면 합친다
  (v2.14.0, 위 egguniverse 항목 참고). `<video src=".m3u8">` 로 직접 재생하는
  페이지는 jwplayer 없이도 `getNativeHlsInfo()` 가 잡는다. hls.js 로 재생해서
  `src` 가 blob: 인 페이지는 전역 hls.js 인스턴스에서 주소를 꺼낸다(`hlsJsSrc`, v2.15.0).
  호스트를 계속 바꾸므로 목록에 없어도 URL이 `/embed/…` `/embed-…` `/e/…`
  형태면 자동 인정(`isEmbedLikePage`) — jwplayer HLS 소스가 실제로 있을 때만
  버튼이 뜨므로 일반 사이트엔 영향 없음.

## 검증/문법 체크

```bash
python -c "import json; json.load(open('manifest.json',encoding='utf-8')); json.load(open('rules.json',encoding='utf-8')); print('JSON OK')"
node --check popup-guard.js && node --check downloader.js && node --check cleaner.js && node --check background.js && node --check popup.js && node --check ebs-downloader.js && node --check dev-reload.js
```

아이콘을 다시 만들려면 (의존성 없이 순수 파이썬으로 PNG 생성):
`tools/make_icons.py` 실행 → `icons/`에 켜짐/꺼짐 8개 파일 생성.
(폴더명을 `_`로 시작하면 크롬이 확장 로드를 거부함 — `_metadata`만 예외)

## 로드/테스트

`chrome://extensions` → 개발자 모드 → 압축해제된 확장 로드 → 이 폴더 선택.
**파일을 저장하면 확장은 1~2초 안에 자동으로 다시 로드된다**(`dev-reload.js`, v2.16.0~). 사이트 탭은 직접 Ctrl+Shift+R.
manifest 문법 오류 등으로 로드가 실패했을 때만 `chrome://extensions`에서 ↻.
Playwright `--load-extension`으로 올린 확장은 `runtime.reload()` 하면 내려가 버리므로 자동 새로고침 자체는 실제 크롬에서 확인한다.

## 현재 상태 (검증 완료)

- 광고 차단: `coverdistilltile.com` 등 실측 도메인 + 화이트리스트로 차단 확인.
- 다운로드 버튼: kissjav 영상 페이지에서 영상 아래에 정상 표시 확인 (스크린샷 검증).
- watchfreejavonline.co: 광고 도메인 실측 후 id:6 화이트리스트 추가 (v2.2.0).
  영상(xxembed.com 임베드) 재생 경로는 허용 목록으로 보존 — 실기기 재생 확인 권장.
- nswpedia.com: 광고 도메인 실측 후 id:7 화이트리스트 추가 (v2.3.0).
  다운로드 링크는 top-level 네비게이션이라 DNR 규칙(resourceTypes에 main_frame
  없음)에 영향받지 않음.
- s23.watchfreejavonline.co: 기존 id:6이 서브도메인까지 커버함을 확인.
  추가 실측 광고/트래커 도메인을 id:1에 등록, 자체 삽입 텔레그램 팝업은
  cleaner.js SITE_SELECTORS로 제거 검증 완료 (v2.4.0). 영상은 여기도
  xxembed.com 임베드라 재생 경로 보존.
- xxembed.com HLS 다운로드 (v2.5.0): watchfreejavonline의 "다운로드" 링크는
  실제 다운로드가 아니라 xxembed 임베드 페이지를 새 탭으로 여는 것뿐
  (진짜 다운로드는 rutood.com 유료). → downloader.js가 xxembed 페이지에서
  HLS 세그먼트를 받아 .ts로 합쳐 저장하는 버튼을 띄움 (우하단 플로팅).
  파일명은 리퍼러(원본 글 슬러그)에서 따옴. 실측: 마스터 m3u8 → 최고 화질
  variant(예: 2.4Mbps) → 세그먼트 69개, CORS 허용 확인, 부분 수신 검증 완료.
  주의: 임베드 URL을 주소창에 직접 열면 리퍼러 없음 → "Embeds disabled".
  반드시 사이트의 다운로드 링크(새 탭)로 열어야 재생·다운로드 모두 동작.
- 임베드 호스트가 글마다 다름 (v2.6.0에서 대응). 실측 3종:
  - `xxembed.com/embed-<id>.html` — 단일 영상, 절대 경로 m3u8.
  - `xxxbed.cyou/p/<id>.html` — 플레이어 없음. `<select>`로 파트를 고르면
    `guccihide.store` 임베드를 iframe에 띄우는 멀티파트 목록 페이지.
    → iframe 안에 버튼을 넣어야 해서 downloader에 `all_frames: true` 적용.
  - `guccihide.store/embed/<id>` — jwplayer HLS인데 소스가 **상대 경로**
    (`/stream/…/master.m3u8`)라 `new URL(file, location.href)`로 절대화 필수.
    세그먼트는 tiktokcdn.com 등 외부 CDN에 있지만 CORS 허용됨(실측).
  멀티파트는 파트마다 리퍼러가 같아 파일명이 겹침 → iframe 안일 때는
  임베드 ID를 파일명에 붙여 구분.
- 영상이 아예 안 받아지는 경우: 임베드 페이지에 "File is no longer available
  as it expired or has been deleted"가 뜨면 원본 파일이 삭제된 것. 확장으로
  해결 불가 (예: chn25060111 글의 guccihide 임베드, 2026-08-16 확인).
- bestjavporn.com: 광고 도메인 실측 후 id:8 화이트리스트 + id:9 배너 정규식
  추가 (v2.9.0). 브라우저에서 실제 로드된 리소스에 규칙을 대입해 검증함 —
  차단: alaphoid/tapioni/nomandswitch/portalfluently/vivodemisrentas/magsrv
  스크립트 + whitetrafsa smartpop iframe(팝언더), 통과: 영상 호스트
  `z6v2p9a8.bkcdn.net`·`video.pornfhd.com`, 썸네일, jQuery, 폰트.
  구글 애널리틱스·클라우드플레어 통계도 같이 차단됨(무해).
- sextb.net: 광고 도메인 실측 후 id:1에 14개 추가 (v2.10.0). 실제 로드된
  리소스 전체에 규칙을 대입해 검증 — 광고/트래커 35개 차단, 플레이어
  (`turboplays.click`)·포스터(`imggle.net`)·샘플(`webstream.ne.jp`)·
  Video.js(`zencdn.net`)·Cloudflare Turnstile은 통과 확인.
  bestjavporn 교훈을 반영해 화이트리스트는 쓰지 않음.
- sextb.net 팝언더: 목적지 `oj.bacchiccupule.qpon` 실측 후 `.qpon`/`.cfd`
  TLD 통째 차단(id:10) + AD_HINTS 반영 (v2.10.4). 정규식이 팝언더는 잡고
  네이버·sextb·turboplays 같은 정상 주소는 안 건드리는 것을 테스트로 확인.
- 다운로드 파일명 (v2.11.0): kissjav처럼 영상 파일이 다른 도메인에 있는 사이트는
  `<a download>`의 파일명이 무시돼 서버 이름으로 저장되던 문제 → `dl-bridge.js`를
  통해 `chrome.downloads`로 저장하도록 변경(실패 시 기존 방식 폴백).
  제목 결정 로직은 단위 테스트로 검증 (kissjav 3케이스 + 임베드/멀티파트 3케이스).
  같은 버전에서 popup-guard의 앵커 차단이 사람이 누른 링크까지 막던 회귀도 수정.
- **정상 사이트 크래시 수정 (v2.11.1)**: `window.open` 고정 방식 때문에
  트립비토즈(tripbtoz.com) 등 `window.open` 에 대입하는 사이트가
  "Application error..." 로 죽던 문제. 접근자 방식으로 교체.
  확장 켠 크롬에서 콘솔 오류로 원인 특정, 수정안은 단위 테스트 5종으로 검증
  (대입 시 예외 없음 / 읽으면 가드 함수 / 광고·`.qpon` 차단 유지 / 정상 주소 통과).
- yamoa58.top: 광고 도메인 실측 후 id:1에 5개 추가 + `/smartpop/` 정규식(id:11)
  (v2.12.0). 평소 크롬에서 실제 로드된 리소스에 규칙을 대입해 검증 —
  greentrafsa/doppiocdn/stripchat.io/xmates/reebr 차단, 플레이어(`sendvid.com`)·
  사이트·jsdelivr·폰트·네이버 통계·Cloudflare Turnstile 은 통과.
  AD_HINTS 도 네이버·트립비토즈·EBS 등 정상 주소에 오탐 없음을 테스트로 확인.
- yamoa58.top 팝언더 (v2.12.1): 목적지 `pagerrentablespotlight.com` 실측,
  `sendvid.com` 플레이어 iframe 에서 열림. 도메인이 랜덤 단어라 쫓는 대신
  `sendvid.com` 을 STRICT_POPUP_HOSTS 에 추가(구조적 차단) + 목적지도 id:1·
  AD_HINTS 에 등록. 엄격 판정이 플레이어 프레임에만 적용되고 사이트 본문·
  네이버·트립비토즈·EBS 는 영향 없음을 테스트로 확인.
- yamoa58.top 다운로드 버튼 (v2.13.0): sendvid 임베드의 mp4 source + og:title 로
  파일명 생성. 실제 페이지(topic/4403)에서 mp4 감지·파일명("속이 빈 남자의 로나
  미트라.mp4")·iframe 안 버튼 가시성 확인. 확장 재로드 후 실저장은 사용자 확인 필요.
- yamoa topic/961 (rubyvid HLS) 파일명 (v2.13.1): 부모 글 페이지가 postMessage 로
  iframe 에 제목 전달 → "IP 아이패드(헤어롤).ts". 확장 재로드 후 실저장은 사용자 확인 필요.
- yamoa topic/892 파일명 (v2.13.2): iframe 에서 부모 글 제목을 원본 탭 제목보다
  우선 → "IP 깔판, 한글 단어.ts" (하네스로 재현·확인).
- 쿠팡 Wing 크래시 수정 (v2.13.3): 사이트가 window.open 을 감쌀 때 생기던 무한 재귀를
  재진입 플래그로 차단. 하네스로 래퍼 1회 실행·1회 열림·광고 차단 유지 확인.
  실제 Wing 화면은 로그인 필요라 사용자 확인 필요.
- egguniverse.com 다운로드 (v2.14.0): 네이티브 HLS 감지 + 분리 오디오 fMP4 합치기.
  node 로 실제 스트림을 받아 ffprobe·디코드·음량·프레임으로 검증. 확장 재로드 후
  버튼 클릭 실저장은 사용자 확인 필요.
- egguniverse 영상 여러 개 (v2.14.1): 영상마다 버튼, 재생 전 영상은 버튼이 재생을
  대신 눌러 주소를 받음. 미니 송북 페이지에 새 코드를 주입해 버튼 3개 배치 확인,
  재생 전이던 Sitcom 을 버튼만으로 받아 "Dunk! Dunk! Dunk! - Sitcom.mp4"(66MB) 생성 확인.
- 쿠팡 페이지 넘김 수정 (v2.14.2): cleaner 가 쿠팡 로딩 레이어를 지워 React 가
  멈추던 문제. 오버레이 판정을 "자식 없음"으로 좁히고 삭제 대신 숨김. 새 판정이
  로딩형 레이어는 건드리지 않고 빈 클릭 함정만 숨기는 것을 쿠팡 페이지에서 확인,
  확장 없는 브라우저에서 같은 페이지 넘김이 정상임도 확인. 확장 재로드 후 실사용은
  사용자 확인 필요.
- nightyd2.top 다운로드 (v2.15.0): hls.js(blob) 재생 페이지에서 전역 인스턴스로
  m3u8 감지 + 숨김 h1 건너뛰고 보이는 제목으로 파일명. 페이지에서 감지·파일명·
  세그먼트 수신 확인, 이어 붙인 결과를 ffprobe·디코드로 확인. 확장 재로드 후 버튼
  클릭 실저장은 사용자 확인 필요.
- nightyd2.top 미디어 문서 플레이어 (v2.15.1): `/hls/playlist` iframe 감지, 1회용
  플레이리스트 재획득, AES-128 복호화. node 하네스로 실제 받기·복호화·ffprobe 확인,
  브라우저에서 재획득·버튼 위치 확인. 확장 재로드 후 실저장은 사용자 확인 필요.
- Gmail 본문 사라짐 수정 (v2.15.2): Gmail 등 구글 웹앱에서 cleaner·hide.css 제외.
  원인(`.adn.ads` 삭제)은 확장 켠 크롬에서 포착·재현. 확장 재로드 후 실사용은 사용자 확인 필요.
- watchfreejavonline 영상 안 보임 수정 (v2.16.1): 플레이어 호스트 2종 허용 + 팝업 차단
  보강. 확장 켠 크롬에서 ipzz-888 실제 재생·광고 탭 0개 확인. xxxbed.cyou 글은 규칙만
  추가했고 재생은 미확인. 새 플레이어(abyss)의 다운로드 버튼은 미지원.
- version 2.16.1.
