// 팝업/팝언더 차단 + 우클릭 차단 해제
// 모든 사이트에서 페이지 스크립트보다 먼저 MAIN world에서 실행됨
(() => {
  // 알려진 광고 네트워크 도메인 패턴 (rules.json과 짝을 이룸)
  const AD_HINTS = /(exoclick|exosrv|exdynsrv|magsrv|realsrv|pemsrv|tsyndicate|trafficstars|juicyads|jads\.co|adsjudo|trafficjunky|adtng|adsterra|highperformanceformat|profitablecpmrate|effectiveratecpm|highcpmgate|popads\.net|popcash|popmyads|popunder|propeller(ads|click)|onclicka|hilltopads|clickadu|clickadilla|adnium|plugrush|trafficfactory|eroadvertising|ero-advertising|adxpansion|ad-maven|javbucks|coverdistilltile|qfanakacp|alfalfaemployeeresource|aboundadmirermyself|portalfluently|vivodemisrentas|illinformed-summer|diagramjawlineunhappy|normal-place\.com|thekav\.co|trafsa|reebr|xmates|smartpop|pagerrentablespotlight|satisfactorilybewitchgreatness|diapsidbuchloe|lib-net\.dev|swordermislike|mulmhitch|agonizingrest|dtscout|dtscdn|mrktmtrcs|crwdcntrl|histats|rmhfrtnd|alaphoid|nomandswitch|tapioni|flushpersist|nresystems|javhd-trk|theporndude|tesorf|grabyourluck|stripchat|strpst|chapturist|doppiocdn|doppiostreams|show-sb|bakestubborn|chnsrv|twinrdengine|adplsr|ozlinedsp|pxltag|marzaent|newshinyd|uuidksinc|yomeno|yetansd|saawsedge|onaudience|bkcdn|mavrtracktor|decafeligiblyhad|dsehybrid|acidic-deal|namebrain\.org|doubleclick|googlesyndication|\.(qpon|cfd)\/)/i;

  // 광고가 심한 사이트: 처음부터 엄격 모드 (같은 사이트 팝업 외 전부 차단)
  // 광고 도메인을 계속 바꾸는 사이트는 여기에 추가
  const STRICT_POPUP_HOSTS = [
    "kissjav.li",
    "kissjav.com",
    "watchfreejavonline.co",
    "xxembed.com",
    "xxxbed.cyou",
    "2471688.xyz",
    "guccihide.store",
    "nswpedia.com",
    "bestjavporn.com",
    "sextb.net",
    // 임베드 플레이어 호스트. 팝언더는 플레이어 iframe 안에서 열리는데
    // 목적지 도메인이 매번 바뀌므로(랜덤 단어 조합) 목적지를 쫓는 대신
    // **플레이어 프레임 자체를 엄격 모드**로 둔다. 영상 재생은 window.open 을
    // 쓰지 않으므로 안전하고, 사이트 주소가 바뀌어도(yamoa58 → yamoaNN) 유효하다.
    "turboplays.click",
    "sendvid.com"
  ];

  // 자체 우클릭 메뉴를 정상적으로 쓰는 서비스 — 우클릭 복원을 적용하지 않음
  // (필요하면 여기에 도메인 추가)
  const RIGHTCLICK_EXCLUDED = [
    "docs.google.com",
    "drive.google.com",
    "www.google.com",
    "figma.com",
    "notion.so",
    "miro.com",
    "canva.com",
    "excalidraw.com",
    "vscode.dev",
    "github.dev",
    "office.com",
    "onedrive.live.com"
  ];

  const host = location.hostname;
  const rightclickExcluded = RIGHTCLICK_EXCLUDED.some(
    (h) => host === h || host.endsWith("." + h)
  );

  // ── 팝업/팝언더 차단 ─────────────────────────────────────────────
  // 기본: 알려진 광고 도메인으로의 window.open만 차단 (정상 사이트의
  // 로그인 팝업 등은 통과). 단, 이 사이트에서 광고 팝업 시도가 한 번이라도
  // 감지되면 "엄격 모드"로 전환해서 외부 도메인 팝업을 전부 차단함
  // — 팝언더를 쓰는 사이트는 매번 랜덤 도메인을 쓰기 때문.
  const isStrictHost = (h) =>
    !!h && STRICT_POPUP_HOSTS.some((s) => h === s || h.endsWith("." + s));

  // 임베드 플레이어가 iframe 안에서 팝언더를 여는 경우가 많다(sextb.net의
  // turboplays.click 등). iframe 안에서는 location.hostname이 플레이어 쪽이라
  // 위 목록에 안 걸리므로, **부모 페이지가 엄격 대상이면 물려받는다**.
  // (iframe의 document.referrer = 임베드한 페이지 주소)
  const parentHost = (() => {
    if (window.top === window.self) return null;
    try {
      return new URL(document.referrer).hostname;
    } catch (e) {
      return null;
    }
  })();

  let strictMode = isStrictHost(host) || isStrictHost(parentHost);

  const fakeWindow = () => ({
    closed: true,
    close() {},
    focus() {},
    blur() {},
    postMessage() {},
    location: { href: "" },
    document: null
  });

  const realOpen = window.open.bind(window);

  // 사이트가 자기 용도로 window.open 을 감싸 둔 경우 그 함수를 기억해 둔다.
  // (차단 대상이 아닌 주소는 사이트 것으로 열어줘야 원래 동작이 유지됨)
  let siteOpen = null;
  // siteOpen 을 부르는 중인지 표시 — **무한 재귀 방지** (v2.13.3)
  //   사이트가 흔히 `const o = window.open; window.open = (...a) => o(...a)` 처럼
  //   감싸는데, 이때 o 는 우리 guardedOpen 이다. 그러면
  //   guardedOpen → siteOpen(래퍼) → o(=guardedOpen) → siteOpen → … 끝없이 돌다
  //   "Maximum call stack size exceeded" 로 죽는다 (쿠팡 Wing 에서 실제 발생).
  //   래퍼 안에서 다시 들어오면 사이트 래퍼를 건너뛰고 원래 open 으로 연다.
  let inSiteOpen = false;

  function guardedOpen(url, ...rest) {
    try {
      const u = new URL(url || "", location.href);
      if (AD_HINTS.test(u.href)) {
        strictMode = true;
        return fakeWindow();
      }
      if (strictMode && u.origin !== location.origin) {
        return fakeWindow();
      }
      // 통과시킬 주소만 사이트 래퍼(있으면)에 넘긴다 → 광고는 여기까지 못 옴
      if (typeof siteOpen === "function" && siteOpen !== guardedOpen && !inSiteOpen) {
        inSiteOpen = true;
        try {
          return siteOpen.call(window, url, ...rest);
        } catch (e) {
        } finally {
          inSiteOpen = false;
        }
      }
      return realOpen(url, ...rest);
    } catch (e) {
      return fakeWindow();
    }
  }

  // 광고 스크립트가 window.open 을 제 것으로 되돌리지 못하게 막되,
  // **대입이 예외를 던지면 안 된다.**
  //   writable:false 로 고정했더니, 자기 코드에서 `window.open = ...` 하는
  //   평범한 사이트(Next.js 등)가 strict mode 에서 TypeError 로 통째로 죽었다
  //   ("Application error: a client-side exception has occurred").
  // → 접근자로 두고 setter 가 대입을 조용히 받아 siteOpen 에 보관만 한다.
  //   읽을 때는 언제나 가드된 함수가 나가므로 보호는 그대로 유지된다.
  try {
    Object.defineProperty(window, "open", {
      configurable: false,
      get() {
        return guardedOpen;
      },
      set(v) {
        if (typeof v === "function") siteOpen = v;
      }
    });
  } catch (e) {
    try {
      window.open = guardedOpen;
    } catch (e2) {}
  }

  // 우회 차단: 팝언더 스크립트가 흔히 쓰는 수법 — 빈 iframe을 만든 뒤
  // 그 안의 "손대지 않은" window.open 을 꺼내 호출한다. 위에서 고정한 건
  // 이 프레임의 window.open 뿐이라 그대로 뚫린다.
  // → iframe의 contentWindow를 꺼낼 때마다 그 창의 open도 갈아끼운다.
  try {
    const desc = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      "contentWindow"
    );
    if (desc && desc.get) {
      Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
        configurable: true,
        get() {
          const w = desc.get.call(this);
          try {
            // 교차 출처면 접근 자체가 막혀 예외 → 무시 (그쪽은 자기 프레임에
            // 주입된 popup-guard가 담당)
            if (w && !w.__mjOpenPatched) {
              w.open = guardedOpen;
              w.__mjOpenPatched = true;
            }
          } catch (e) {}
          return w;
        }
      });
    }
  } catch (e) {}

  // 광고 도메인으로 향하는 <a target="_blank"> 하이재킹 차단
  document.addEventListener(
    "click",
    (ev) => {
      const a = ev.target && ev.target.closest && ev.target.closest("a[href]");
      if (!a) return;
      if (AD_HINTS.test(a.href)) {
        strictMode = true;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        return;
      }
      // window.open 대신 <a target="_blank"> 클릭을 "합성"해서 새 창을 여는
      // 팝언더가 있어 엄격 모드에서는 이것도 막는다.
      // 단 **스크립트가 만든 클릭만** 막을 것 — isTrusted 로 구분한다.
      // (사람이 직접 누른 외부 링크까지 막으면 watchfreejavonline의 "다운로드"
      //  처럼 새 탭으로 여는 정상 기능이 죽는다. 실제로 그런 적 있음)
      if (!strictMode || a.target !== "_blank" || ev.isTrusted) return;
      try {
        if (new URL(a.href, location.href).origin !== location.origin) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
      } catch (e) {}
    },
    true
  );

  // 위 리스너의 사각지대: **문서에 붙이지 않은** <a target="_blank"> 를 만들어
  // 바로 .click() 하면 이벤트가 document 까지 올라오지 않는다
  // (abyssplayer 의 popup method:"anchor"). → click() 자체에서 같은 판정을 한다.
  // 사람이 누르는 클릭은 이 메서드를 거치지 않으므로 영향 없음.
  try {
    const realClick = HTMLElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click() {
      try {
        if (this.href) {
          if (AD_HINTS.test(this.href)) {
            strictMode = true;
            return;
          }
          if (
            strictMode &&
            this.target === "_blank" &&
            new URL(this.href).origin !== location.origin
          ) {
            return;
          }
        }
      } catch (e) {}
      return realClick.call(this);
    };
  } catch (e) {}

  // ── 우클릭/드래그/복사 차단 해제 ─────────────────────────────────
  if (!rightclickExcluded) {
    // 사이트가 등록한 차단 핸들러가 이벤트를 받기 전에 캡처 단계(window)에서
    // 전파를 끊음 → 아무도 preventDefault를 못 하므로 기본 동작이 살아남.
    // 차단 핸들러가 없는 평범한 사이트에서는 아무 영향 없음.
    ["contextmenu", "selectstart", "dragstart", "copy"].forEach((type) => {
      window.addEventListener(
        type,
        (ev) => {
          ev.stopImmediatePropagation();
        },
        true
      );
    });

    // 인라인 속성(oncontextmenu="return false" 등) 무력화
    const clearInlineBlockers = () => {
      document.oncontextmenu = null;
      document.onselectstart = null;
      document.ondragstart = null;
      if (document.body) {
        document.body.oncontextmenu = null;
        document.body.onselectstart = null;
        document.body.ondragstart = null;
      }
    };
    clearInlineBlockers();

    document.addEventListener("DOMContentLoaded", () => {
      clearInlineBlockers();

      // CSS(user-select: none)로 드래그 선택을 막아둔 사이트에서만 강제 해제
      // (모든 사이트에 걸면 버튼 텍스트까지 선택되는 부작용이 있어서 조건부 적용)
      const bodyStyle = getComputedStyle(document.body);
      if (bodyStyle.userSelect === "none" || bodyStyle.webkitUserSelect === "none") {
        const style = document.createElement("style");
        style.textContent =
          "html, body, body * { user-select: text !important; -webkit-user-select: text !important; }";
        document.documentElement.appendChild(style);
      }
    });
  }
})();
