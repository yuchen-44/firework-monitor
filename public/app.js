const LIMITS = {
  temperature: 35,
  humidity: 80,
  light: 2000,
  gasMid: 30,
  gasHigh: 70,
  history: 60
};

const state = {
  token: "",
  server: "blynk.cloud",
  interval: 2000,
  timer: null,
  running: false,
  serverHasToken: false,
  lastAlarm: null,
  history: {
    temperature: [],
    humidity: [],
    gas: [],
    lux: []
  }
};

const $ = (selector) => document.querySelector(selector);

const elements = {
  form: $("#settingsForm"),
  token: $("#tokenInput"),
  server: $("#serverInput"),
  interval: $("#intervalInput"),
  connect: $("#connectButton"),
  pause: $("#pauseButton"),
  clear: $("#clearHistoryButton"),
  statusBand: $("#statusBand"),
  alarmTitle: $("#alarmTitle"),
  deviceStatus: $("#deviceStatus"),
  lastUpdated: $("#lastUpdated"),
  values: {
    temperature: $("#temperatureValue"),
    humidity: $("#humidityValue"),
    gas: $("#gasPercentValue"),
    mq2: $("#mq2Value"),
    lux: $("#luxValue"),
    flame: $("#flameValue")
  },
  cards: {
    temperature: $(".metric-card.temperature"),
    humidity: $(".metric-card.humidity"),
    gas: $(".metric-card.gas"),
    mq2: $(".metric-card.mq2"),
    lux: $(".metric-card.light"),
    flame: $(".metric-card.flame")
  },
  ranges: {
    temperature: $("#temperatureRange"),
    humidity: $("#humidityRange"),
    gas: $("#gasRange"),
    lux: $("#luxRange")
  },
  charts: {
    temperature: $("#temperatureChart"),
    humidity: $("#humidityChart"),
    gas: $("#gasChart"),
    lux: $("#luxChart")
  },
  eventLog: $("#eventLog")
};

function toNumber(value) {
  if (Array.isArray(value)) return toNumber(value[value.length - 1]);
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatNumber(value, digits = 1) {
  return value === null ? "--" : value.toFixed(digits);
}

function formatInteger(value) {
  return value === null ? "--" : String(Math.round(value));
}

function setRisk(card, risk) {
  card.dataset.risk = risk;
}

function getGasLabel(value) {
  if (value === null) return "normal";
  if (value > LIMITS.gasHigh) return "high";
  if (value > LIMITS.gasMid) return "mid";
  return "normal";
}

function addHistory(key, value) {
  if (value === null) return;
  const series = state.history[key];
  series.push(value);
  if (series.length > LIMITS.history) series.shift();
}

function drawChart(canvas, values, color) {
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  ctx.strokeStyle = "#d7e0e5";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i <= 3; i++) {
    const y = (height / 4) * i;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  if (values.length < 2) {
    ctx.fillStyle = "#66727d";
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText("Waiting for data", 12, 28);
    return;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padding = 14;
  const plotWidth = width - padding * 2;
  const plotHeight = height - padding * 2;

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();

  values.forEach((value, index) => {
    const x = padding + (plotWidth * index) / (values.length - 1);
    const y = padding + plotHeight - ((value - min) / range) * plotHeight;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  ctx.stroke();
}

function updateRange(key, unit) {
  const values = state.history[key];
  if (!values.length) {
    elements.ranges[key].textContent = "--";
    return;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  elements.ranges[key].textContent = `${min.toFixed(1)} - ${max.toFixed(1)} ${unit}`;
}

function redrawCharts() {
  drawChart(elements.charts.temperature, state.history.temperature, "#c83b3b");
  drawChart(elements.charts.humidity, state.history.humidity, "#3269a8");
  drawChart(elements.charts.gas, state.history.gas, "#b7791f");
  drawChart(elements.charts.lux, state.history.lux, "#007c78");
  updateRange("temperature", "°C");
  updateRange("humidity", "%");
  updateRange("gas", "%");
  updateRange("lux", "lx");
}

function logEvent(message, tone = "info") {
  const item = document.createElement("li");
  const time = new Date();
  item.dataset.tone = tone;
  item.innerHTML = `<b>${message}</b><time>${time.toLocaleTimeString()}</time>`;
  elements.eventLog.prepend(item);

  while (elements.eventLog.children.length > 8) {
    elements.eventLog.lastElementChild.remove();
  }
}

function setStatus({ alarm, online, fetchedAt }) {
  elements.statusBand.classList.toggle("alarm", alarm);
  elements.alarmTitle.textContent = alarm ? "Alarm active" : "Environment safe";
  elements.deviceStatus.textContent = online ? "Device online" : "Device offline";
  elements.deviceStatus.className = `pill ${online ? "good" : "bad"}`;
  elements.lastUpdated.textContent = fetchedAt ? new Date(fetchedAt).toLocaleString() : "--";

  if (state.lastAlarm !== alarm) {
    if (state.lastAlarm !== null) {
      logEvent(alarm ? "Alarm triggered" : "Alarm cleared", alarm ? "bad" : "good");
    }
    state.lastAlarm = alarm;
  }
}

function updateMetrics(summary) {
  const pins = summary.pins || {};
  const temperature = toNumber(pins.v0);
  const humidity = toNumber(pins.v1);
  const alarmPin = toNumber(pins.v2);
  const mq2 = toNumber(pins.v3);
  const lux = toNumber(pins.v4);
  const flame = toNumber(pins.v5);
  const gas = toNumber(pins.v6);

  const temperatureRisk = temperature !== null && temperature > LIMITS.temperature ? "high" : "normal";
  const humidityRisk = humidity !== null && humidity > LIMITS.humidity ? "high" : "normal";
  const gasRisk = getGasLabel(gas);
  const lightRisk = lux !== null && lux > LIMITS.light ? "high" : "normal";
  const flameRisk = flame === 1 ? "high" : "normal";
  const alarm = alarmPin === 1 || temperatureRisk === "high" || humidityRisk === "high" || gasRisk === "high" || lightRisk === "high" || flameRisk === "high";

  elements.values.temperature.textContent = formatNumber(temperature, 1);
  elements.values.humidity.textContent = formatNumber(humidity, 0);
  elements.values.gas.textContent = gas === null ? "--" : gas.toFixed(0);
  elements.values.mq2.textContent = formatInteger(mq2);
  elements.values.lux.textContent = formatInteger(lux);
  elements.values.flame.textContent = flame === null ? "--" : flame === 1 ? "Flame Detected" : "No Flame";

  setRisk(elements.cards.temperature, temperatureRisk);
  setRisk(elements.cards.humidity, humidityRisk);
  setRisk(elements.cards.gas, gasRisk);
  setRisk(elements.cards.mq2, "normal");
  setRisk(elements.cards.lux, lightRisk);
  setRisk(elements.cards.flame, flameRisk);
  setStatus({ alarm, online: Boolean(summary.online), fetchedAt: summary.fetchedAt });

  addHistory("temperature", temperature);
  addHistory("humidity", humidity);
  addHistory("gas", gas);
  addHistory("lux", lux);
  redrawCharts();
}

function currentQuery() {
  const params = new URLSearchParams();
  params.set("server", state.server);
  return params.toString();
}

async function pollOnce() {
  if (!state.running) return;
  elements.connect.disabled = true;

  try {
    const response = await fetch(`/api/blynk?${currentQuery()}`, {
      headers: state.token ? { "x-blynk-token": state.token } : {}
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || "Unable to read Blynk data");
    }

    updateMetrics(payload);
  } catch (error) {
    elements.statusBand.classList.remove("alarm");
    elements.alarmTitle.textContent = "Connection failed";
    elements.deviceStatus.textContent = "Not connected";
    elements.deviceStatus.className = "pill bad";
    elements.lastUpdated.textContent = error.message;
    logEvent(error.message, "bad");
    stopPolling(false);
  } finally {
    elements.connect.disabled = false;
  }
}

function startPolling() {
  clearInterval(state.timer);
  state.running = true;
  elements.pause.disabled = false;
  elements.pause.textContent = "Pause";
  pollOnce();
  state.timer = setInterval(pollOnce, state.interval);
}

function stopPolling(showEvent = true) {
  state.running = false;
  clearInterval(state.timer);
  elements.pause.disabled = false;
  elements.pause.textContent = "Resume";
  if (showEvent) logEvent("Monitoring paused");
}

function saveSettings() {
  localStorage.setItem("firework-monitor-server", state.server);
  localStorage.setItem("firework-monitor-interval", String(state.interval));
  localStorage.removeItem("firework-monitor-token");
}

async function loadConfig() {
  try {
    const response = await fetch("/api/config");
    const config = await response.json();
    state.serverHasToken = Boolean(config.hasServerToken);
    state.server = localStorage.getItem("firework-monitor-server") || config.defaultServer || "blynk.cloud";
    state.token = "";
    state.interval = Number(localStorage.getItem("firework-monitor-interval") || state.interval);
    elements.server.value = state.server;
    elements.token.value = "";
    elements.interval.value = String(state.interval);

    if (state.serverHasToken && !state.token) {
      elements.token.placeholder = "Optional: server token is also configured";
    }
  } catch (_) {
    // Static UI still works once the API server is available.
  }
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  state.token = elements.token.value.trim();
  state.server = elements.server.value.trim() || "blynk.cloud";
  state.interval = Number(elements.interval.value);

  if (!state.token && !state.serverHasToken) {
    logEvent("Enter a Blynk Auth Token", "bad");
    return;
  }

  saveSettings();
  logEvent("Started monitoring Blynk data", "good");
  startPolling();
});

elements.pause.addEventListener("click", () => {
  if (state.running) {
    stopPolling();
    return;
  }
  if (!state.token && !state.serverHasToken) {
    logEvent("Connect to Blynk first", "bad");
    return;
  }
  startPolling();
});

elements.clear.addEventListener("click", () => {
  state.history.temperature = [];
  state.history.humidity = [];
  state.history.gas = [];
  state.history.lux = [];
  redrawCharts();
  logEvent("Trend data cleared");
});

window.addEventListener("resize", redrawCharts);

loadConfig().then(() => {
  redrawCharts();
  logEvent("Dashboard ready");
});
