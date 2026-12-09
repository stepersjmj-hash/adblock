// 개발용 자동 새로고침 (압축해제로 설치한 경우에만 동작) — background.js 맨 끝에서 importScripts 로 불러온다.
// 1초마다 확장 파일을 다시 읽어 처음 로드됐을 때와 내용이 달라졌는지 비교하고, 달라졌으면 확장을 다시 로드한다.
// 압축해제 확장은 chrome-extension:// 파일을 디스크에서 바로 읽으므로 fetch 로 바뀐 내용을 볼 수 있다.
// 매번 chrome.storage 를 호출하므로(확장 API 호출은 유휴 타이머를 초기화) 서비스 워커가 잠들지 않고,
// 그래도 꺼졌을 때를 대비해 30초 알람과 브라우저 시작 이벤트로 다시 깨운다.
// 사이트 탭에 이미 들어간 콘텐트 스크립트는 옛 버전 그대로라 탭은 직접 새로고침(F5)해야 한다
// (입력 중인 글이 날아갈 수 있어 탭은 자동으로 새로고침하지 않는다).
// 감시할 파일을 추가하면 DEV_WATCH 에도 넣는다.

const DEV_WATCH = [
  "manifest.json", "rules.json", "background.js", "dev-reload.js", "cleaner.js", "dl-bridge.js",
  "downloader.js", "ebs-downloader.js", "hide.css", "popup-guard.js", "popup.html", "popup.js",
];
const DEV_BASE_KEY = "mjab-dev-base"; // storage.session: 로드 시점 파일 해시 (확장을 다시 로드하면 비워짐)
const DEV_ALARM = "mjab-dev-reload";

let devChecking = false;
let devTimer = 0;

async function devFilesHash() {
  const parts = await Promise.all(DEV_WATCH.map((f) =>
    fetch(chrome.runtime.getURL(f), { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : "(없음)"))
      .catch(() => "(없음)")));
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\u0000")));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function devCheck() {
  if (devChecking) return;
  devChecking = true;
  try {
    const o = await chrome.storage.session.get(DEV_BASE_KEY);
    const now = await devFilesHash();
    if (!o[DEV_BASE_KEY]) await chrome.storage.session.set({ [DEV_BASE_KEY]: now });
    else if (o[DEV_BASE_KEY] !== now) chrome.runtime.reload();
  } catch {
    // 다음 확인에서 다시 시도
  } finally {
    devChecking = false;
  }
}

async function devStart() {
  if ((await chrome.management.getSelf()).installType !== "development") return;
  if (!devTimer) devTimer = setInterval(devCheck, 1000);
  chrome.alarms.create(DEV_ALARM, { periodInMinutes: 0.5 });
  devCheck();
}

// 서비스 워커가 다시 깨어나도록 이벤트를 등록해 둔다(깨어나면 아래 devStart 가 다시 돈다).
// onInstalled 는 다시 로드 직후에 와서 새 서비스 워커가 바로 기준 해시를 잡게 한다.
chrome.runtime.onInstalled.addListener(() => {});
chrome.runtime.onStartup.addListener(() => {});
chrome.alarms.onAlarm.addListener(() => {});
devStart();
