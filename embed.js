const path = location.pathname.split("/").filter(Boolean);
const params = new URLSearchParams(location.search);
const host = document.getElementById("host");
const shell = document.getElementById("playerShell");
const loadingCover = document.getElementById("loadingCover");
const tools = document.getElementById("playerTools");
const trigger = document.getElementById("settingsTrigger");
const menu = document.getElementById("settingsMenu");
const closeButton = document.getElementById("settingsClose");
const qualitySelect = document.getElementById("qualitySelect");
const subtitleSelect = document.getElementById("subtitleSelect");
const audioSelect = document.getElementById("audioSelect");
const speedSelect = document.getElementById("speedSelect");

const allowed = [
  "brandLogo", "poster", "watermark", "exit", "download", "uiScale",
  "controlBg", "font", "muted", "sub", "autoplay", "autonext", "autoskip", "dub"
];
const sourceParams = new URLSearchParams();
for (const key of allowed) {
  const value = params.get(key);
  if (value !== null) sourceParams.set(key, value);
}
sourceParams.set("brandColor", "ffffff");
sourceParams.set("sub", params.get("sub") || "en");
sourceParams.set("font", params.get("font") || "Manrope");
sourceParams.set("hide", "settings,subtitles,server");
sourceParams.set("fs", "parent");

let route = "movie/27205";
if (path[1] === "movie" && path[2]) {
  route = `movie/${encodeURIComponent(path[2])}`;
} else if (path[1] === "tv" && path[2]) {
  route = `tv/${encodeURIComponent(path[2])}/${encodeURIComponent(path[3] || "1")}/${encodeURIComponent(path[4] || "1")}`;
} else if (path[1] === "anilist" && path[2]) {
  route = `anilist/${encodeURIComponent(path[2])}/${encodeURIComponent(path[3] || "1")}`;
}

const playerUrl = new URL(`https://embed.vidrift.net/embed/${route}`);
sourceParams.forEach((value, key) => playerUrl.searchParams.set(key, value));
host.src = playerUrl.toString();

const progressKey = `cinemaflow:${path.slice(1).join(":")}`;
let started = false;
let controlsVisible = true;
let menuOpen = false;
let playerState = null;
let wasPlaying = false;
let checkedDefaultQuality = false;
let checkedDefaultAudio = false;
tools.classList.add("visible");

function send(message) {
  host.contentWindow?.postMessage(message, "https://embed.vidrift.net");
}

function hideLoadingCover() {
  if (started) return;
  started = true;
  loadingCover.classList.add("hidden");
}

function setControlsVisible(visible) {
  controlsVisible = visible;
  tools.classList.toggle("visible", visible || menuOpen);
}

function populate(select, options, current, fallback) {
  const entries = Array.isArray(options) && options.length ? options : fallback;
  select.replaceChildren();
  for (const option of entries) {
    const item = document.createElement("option");
    item.value = String(option.value);
    item.textContent = option.label;
    select.appendChild(item);
  }
  select.value = String(current ?? entries[0]?.value ?? "");
  if (!select.value && entries.length) select.selectedIndex = 0;
}

function findOption(options, pattern) {
  return options.find((option) => pattern.test(`${option.label || ""} ${option.value || ""}`));
}

function updateSettings(state) {
  playerState = state;
  populate(qualitySelect, state.qualities, state.quality, [{ value:"auto", label:"Auto" }]);
  populate(subtitleSelect, state.subtitles, state.subtitle, [
    { value:"off", label:"Off" }, { value:"en", label:"English" }
  ]);
  populate(audioSelect, state.audios, state.audio, [{ value:"0", label:"Original audio" }]);
  speedSelect.value = String(state.speed || 1);

  if (!checkedDefaultQuality && Array.isArray(state.qualities) && state.qualities.length) {
    checkedDefaultQuality = true;
    const quality = findOption(state.qualities, /\b(?:4k|2160p?)\b/i);
    if (quality && String(state.quality) !== String(quality.value)) {
      setOption("quality", quality.value);
    }
  }
  if (!checkedDefaultAudio && Array.isArray(state.audios) && state.audios.length) {
    checkedDefaultAudio = true;
    const audio = findOption(state.audios, /english|\beng\b|(?:^|[^a-z])en(?:$|[^a-z])/i);
    if (audio && String(state.audio) !== String(audio.value)) {
      setOption("audio", audio.value);
    }
  }
}

function openSettings() {
  wasPlaying = playerState ? !playerState.paused : params.get("autoplay") !== "0";
  menuOpen = true;
  menu.hidden = false;
  trigger.setAttribute("aria-expanded", "true");
  setControlsVisible(true);
  send({ type:"vidrift:pause" });
  send({ type:"vidrift:get-state" });
}

function closeSettings(resume) {
  menuOpen = false;
  menu.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  setControlsVisible(controlsVisible);
  if (resume && wasPlaying) send({ type:"vidrift:play" });
  wasPlaying = false;
}

function setOption(field, value) {
  send({ type:"vidrift:set", [field]:value });
}

trigger.addEventListener("click", () => menuOpen ? closeSettings(true) : openSettings());
closeButton.addEventListener("click", () => closeSettings(true));
qualitySelect.addEventListener("change", () => {
  checkedDefaultQuality = true;
  setOption("quality", qualitySelect.value);
});
subtitleSelect.addEventListener("change", () => setOption("subtitle", subtitleSelect.value));
audioSelect.addEventListener("change", () => {
  checkedDefaultAudio = true;
  setOption("audio", audioSelect.value);
});
speedSelect.addEventListener("change", () => setOption("speed", Number(speedSelect.value)));

window.addEventListener("message", (event) => {
  if (event.origin !== "https://embed.vidrift.net" || event.source !== host.contentWindow) return;
  const message = event.data;
  if (["vidrift:unpaused","vidrift:progress","vidrift:wont-play","vidrift:ended"].includes(message?.type) ||
      (message?.type === "vidrift:state" && message.paused === false)) {
    hideLoadingCover();
  }
  if (message?.type === "vidrift:ui-visible") setControlsVisible(true);
  if (message?.type === "vidrift:ui-hidden" && !menuOpen) setControlsVisible(false);
  if (message?.type === "vidrift:state") updateSettings(message);
  if (message?.type === "vidrift:paused") {
    if (Number.isFinite(Number(message.currentTime))) {
      localStorage.setItem(progressKey, String(Number(message.currentTime)));
    }
    if (!menuOpen && playerState) playerState = { ...playerState, paused:true };
  }
  if (message?.type === "vidrift:unpaused") {
    if (menuOpen) closeSettings(false);
    if (playerState) playerState = { ...playerState, paused:false };
  }
  if (message?.type === "vidrift:progress" && Number.isFinite(Number(message.currentTime))) {
    localStorage.setItem(progressKey, String(Number(message.currentTime)));
  }
  if (message?.type === "vidrift:ended") localStorage.removeItem(progressKey);

  if (message?.type === "vidrift:fullscreen") {
    if (message.fill) {
      shell.classList.toggle("fills", Boolean(message.on));
      send({ type:"vidrift:fullscreen-state", on:Boolean(message.on) });
    } else if (message.on && !document.fullscreenElement) {
      shell.requestFullscreen?.().then(() => send({ type:"vidrift:fullscreen-state", on:true })).catch(() => {});
    } else if (!message.on && document.fullscreenElement === shell) {
      document.exitFullscreen?.().then(() => send({ type:"vidrift:fullscreen-state", on:false })).catch(() => {});
    }
  }
  window.parent.postMessage(message, "*");
});

shell.addEventListener("mousemove", () => {
  if (!menuOpen) setControlsVisible(true);
});
shell.addEventListener("mouseleave", () => {
  if (menuOpen) closeSettings(true);
  if (playerState?.paused === false) setControlsVisible(false);
});
shell.addEventListener("touchstart", () => setControlsVisible(true), { passive:true });
document.addEventListener("fullscreenchange", () => {
  send({ type:"vidrift:fullscreen-state", on:document.fullscreenElement === shell });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuOpen) closeSettings(true);
});

host.addEventListener("load", () => {
  send({ type:"vidrift:get-state" });
  const savedTime = Number(localStorage.getItem(progressKey)) || 0;
  if (savedTime > 0) send({ type:"vidrift:resume", currentTime:savedTime });
  if (params.get("autoplay") !== "0") send({ type:"vidrift:play" });
});
