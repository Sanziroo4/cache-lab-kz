import { chart, makeHistogram, paintHistogram, paintLatency } from "./charts.js";

const $ = id => document.getElementById(id);
const measureButton = $("start");
const exportButton = $("export");
const progress = $("progress");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const histogramChart = chart($("histogram"), paintHistogram, motionPreference);
const latencyChart = chart($("latency"), paintLatency, motionPreference);
const int = new Intl.NumberFormat("kk-KZ");
const decimal = new Intl.NumberFormat("kk-KZ", { maximumFractionDigits: 1 });
const demoRows = [
  { kib: 4, value: 2 }, { kib: 16, value: 2.2 }, { kib: 64, value: 5 },
  { kib: 256, value: 5.3 }, { kib: 1024, value: 10 },
  { kib: 4096, value: 13 }, { kib: 16384, value: 34 }, { kib: 65536, value: 53 },
];

// Алғашқы экранға тұрақты үлгі дерек жасаймыз.
function demoDistribution(center, spread) {
  let seed = 943845;
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  return Array.from({ length: 180 }, () => {
    const sum = next() + next() + next() + next();
    return Math.round(center + (sum - 2) * spread);
  });
}

function median(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const formatSize = kib => kib < 1024 ? kib + " КБ" : kib / 1024 + " МБ";
let current;
let worker;
let benchmarkTimeout;

function update(data, initial = false) {
  current = data;
  const { rows, series, labels, demo } = data;
  const unit = demo ? "TSC" : "нс/оқу";
  $("mode").lastChild.nodeValue = demo ? "Үлгі дерек" : "Браузер өлшемі";
  $("hist-title").textContent = demo ? "Hit / Miss үлестірімі" : "4 КБ / 64 МБ үлестірімі";
  $("hist-desc").textContent = demo ? "Кэш күйінің оқу уақытына әсері" : "Шағын және үлкен массивтердің кідірісі";
  $("hist-axis").textContent = demo ? "TSC тактілері · үлгі" : "Бір оқуға шаққандағы уақыт, нс";
  $("latency-desc").textContent = demo ? "Массив өлшемі өскендегі кідіріс үлгісі" : "Әр өлшем бойынша оқу кідірісінің медианасы";
  $("latency-label").textContent = demo ? "4 КБ – 64 МБ" : "нс/оқу";
  $("series-a").textContent = labels[0];
  $("series-b").textContent = labels[1];
  $("metric-a-label").textContent = labels[0] + " медианасы";
  $("metric-b-label").textContent = labels[1] + " медианасы";
  document.querySelectorAll(".metric-unit").forEach(item => { item.textContent = " " + unit; });
  $("metric-a").textContent = decimal.format(median(series[0]));
  $("metric-b").textContent = decimal.format(median(series[1]));
  $("count").textContent = int.format(demo ? series[0].length + series[1].length : rows.reduce((total, row) => total + row.samples.length, 0));
  const first = rows[0].value;
  const last = rows[rows.length - 1].value;
  $("ratio").textContent = demo ? "Үлгі" : first > 0 ? "64 МБ / 4 КБ · " + decimal.format(last / first) + "×" : "Өлшем дайын";
  $("result-note").textContent = demo ? "Кестеде жад кідірісінің үлгі мәндері көрсетілген." : "Кідіріс — бір оқуға шаққандағы жуық уақыт.";
  $("table-unit").textContent = demo ? "Шартты кідіріс" : "Медиана, нс/оқу";

  const chartRows = rows.map(row => ({
    ...row,
    size: formatSize(row.kib),
    text: formatSize(row.kib) + " · " + decimal.format(row.value) + (demo ? " · үлгі" : " нс/оқу"),
  }));
  const tableRows = chartRows.map((row, index) => {
    const tr = document.createElement("tr");
    tr.style.setProperty("--row", index);
    const cells = [row.size, decimal.format(row.value), demo ? "—" : int.format(row.samples.length)];
    for (const value of cells) {
      const cell = document.createElement("td");
      cell.textContent = value;
      tr.append(cell);
    }
    return tr;
  });

  $("results").replaceChildren(...tableRows);
  histogramChart.update({ ...makeHistogram(series), labels }, initial ? 360 : 0);
  latencyChart.update({ rows: chartRows, demo }, initial ? 490 : 100);
}

function finish(status) {
  clearTimeout(benchmarkTimeout);
  worker?.terminate();
  worker = undefined;
  progress.hidden = true;
  measureButton.disabled = false;
  $("start-label").textContent = current.demo ? "Өлшеуді бастау" : "Қайта өлшеу";
  $("run-status").textContent = status;
}

measureButton.addEventListener("click", () => {
  measureButton.disabled = true;
  $("start-label").textContent = "Өлшеніп жатыр";
  $("run-status").textContent = "Массивтер дайындалып жатыр…";
  progress.hidden = false;
  progress.value = 0;
  try {
    worker = new Worker(new URL("./benchmark.js", import.meta.url));
  } catch {
    finish("Өлшеу басталмады. Сайтты веб-сервер арқылы ашып көр.");
    return;
  }
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") {
      progress.value = data.done / data.total * 100;
      $("run-status").textContent = `${data.done}/${data.total} · ${formatSize(data.kib)} өлшенді`;
      return;
    }
    if (data.type === "result") {
      const rows = data.rows.map(row => ({ ...row, value: median(row.samples) }));
      update({ rows, series: [rows[0].samples, rows[rows.length - 1].samples], labels: ["4 КБ", "64 МБ"], demo: false });
      finish("Өлшеу аяқталды. График пен кесте жаңарды.");
      return;
    }
    finish("Өлшеу аяқталмады. Қайта іске қосып көр.");
  };
  worker.onerror = () => finish("Өлшеу басталмады. Сайтты веб-сервер арқылы ашып көр.");
  benchmarkTimeout = setTimeout(() => finish("Өлшеу уақыты аяқталды. Басқа қойындыларды жауып, қайта өлше."), 45000);
  worker.postMessage("start");
});

exportButton.addEventListener("click", () => {
  const rows = ["source,scenario,array_kib,sample,value,unit"];
  if (current.demo) {
    current.series.forEach((samples, group) => {
      samples.forEach((value, index) => {
        rows.push(["demo", group === 0 ? "hit" : "miss", "", index + 1, value, "tsc_ticks"].join(","));
      });
    });
    current.rows.forEach(row => rows.push(["demo", "memory_curve", row.kib, "", row.value, "illustrative"].join(",")));
  } else {
    current.rows.forEach(row => row.samples.forEach((value, index) => {
      rows.push(["browser", "dependent_read_batch", row.kib, index + 1, value.toFixed(3), "ns_per_read"].join(","));
    }));
  }
  const url = URL.createObjectURL(new Blob([rows.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = current.demo ? "cache-lab-demo.csv" : "cache-lab-browser.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
});

const levelNotes = {
  L1: "L1 — ядроға ең жақын кэш деңгейі. Көлемі шағын, кідірісі қысқа.",
  L2: "L2 — L1-ге сыймаған деректерді ұстайтын келесі кэш деңгейі.",
  L3: "L3 — жиі бірнеше ядроға ортақ болатын, көлемі үлкен кэш деңгейі.",
  RAM: "RAM — бағдарламалар жұмыс істейтін жедел жад. Оған жүгіну әдетте кэштен баяуырақ.",
};
const levelButtons = [...document.querySelectorAll("[data-level]")];
levelButtons.forEach(button => button.addEventListener("click", () => {
  levelButtons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
  $("level-description").textContent = levelNotes[button.dataset.level];
}));

const navLinks = [...document.querySelectorAll("nav a")];
function selectSection() {
  const hash = location.hash || "#olsheu";
  navLinks.forEach(link => {
    if (link.hash === hash) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
window.addEventListener("hashchange", selectSection);
selectSection();

const motion = $("motion");
function setMotion(paused) {
  document.body.classList.toggle("motion-paused", paused);
  motion.setAttribute("aria-pressed", String(paused));
  const label = paused ? "Фон анимациясын жалғастыру" : "Фон анимациясын тоқтату";
  motion.setAttribute("aria-label", label);
  motion.title = label;
}
motion.addEventListener("click", () => setMotion(motion.getAttribute("aria-pressed") === "false"));
motionPreference.addEventListener("change", event => setMotion(event.matches));
setMotion(motionPreference.matches);

const mismatch = $("mismatch");
mismatch.addEventListener("change", () => {
  $("early-meter").value = Number(mismatch.value);
  $("early-ops").textContent = mismatch.value;
});

// Кестенің алғашқы анимациясы бөлім экранға кіргенде басталады.
if (!motionPreference.matches) {
  const resultsSection = $("korytyndy");
  resultsSection.classList.add("awaiting-view");
  const resultsObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      resultsSection.classList.remove("awaiting-view");
      resultsObserver.disconnect();
    }
  }, { threshold: 0.05 });
  resultsObserver.observe(resultsSection);
}

update({ rows: demoRows, series: [demoDistribution(45, 27), demoDistribution(252, 58)], labels: ["Hit", "Miss"], demo: true }, true);
