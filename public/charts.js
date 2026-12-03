const colors = {
  sage: "#8b9e83",
  cream: "#c7cbb8",
  grid: "#c7cbb833",
  text: "#c7cbb8",
};

function grid(ctx, area, top, format) {
  ctx.lineWidth = 1;
  ctx.font = '11px "Golos Text", sans-serif';
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let line = 0; line <= 4; line++) {
    const y = area.bottom - area.height * line / 4;
    ctx.strokeStyle = colors.grid;
    ctx.beginPath();
    ctx.moveTo(area.left, y);
    ctx.lineTo(area.right, y);
    ctx.stroke();
    ctx.fillStyle = colors.text;
    ctx.fillText(format(top * line / 4), area.left - 7, y);
  }
}

function xLabel(ctx, value, x, area) {
  ctx.font = '11px "Golos Text", sans-serif';
  ctx.fillStyle = colors.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(value, x, area.bottom + 8);
}

export function makeHistogram(series) {
  const values = series.flat();
  const min = Math.max(0, Math.floor(Math.min(...values) * .93));
  const max = Math.ceil(Math.max(...values) * 1.04);
  const total = 25;
  const step = (max - min || 1) / total;
  const bins = Array.from({ length: total }, (_, index) => ({
    from: min + index * step,
    to: min + (index + 1) * step,
    counts: [0, 0],
  }));
  series.forEach((samples, seriesIndex) => {
    samples.forEach(value => {
      const bin = Math.min(total - 1, Math.max(0, Math.floor((value - min) / step)));
      bins[bin].counts[seriesIndex]++;
    });
  });
  return { bins, min, max };
}

export function paintHistogram(ctx, area, model, fraction) {
  const { bins, min, max } = model;
  const largest = Math.max(1, ...bins.flatMap(bin => bin.counts));
  const top = Math.ceil(largest / 4) * 4;
  grid(ctx, area, top, n => n.toFixed(0));
  const width = area.width / bins.length;
  bins.forEach((bin, i) => {
    const x = area.left + i * width;
    bin.counts.forEach((sum, j) => {
      const height = area.height * sum / top * fraction;
      ctx.fillStyle = j === 0 ? colors.sage : colors.cream;
      ctx.fillRect(x + 1 + j * width / 2, area.bottom - height, Math.max(1, width / 2 - 1.5), height);
    });
  });
  const marks = area.width < 280 ? 2 : 4;
  for (let i = 0; i <= marks; i++) {
    const step = i / marks;
    xLabel(ctx, Math.round(min + (max - min) * step), area.left + step * area.width, area);
  }
  return bins.map((bin, i) => ({
    x: area.left + (i + .5) * width,
    text: `${bin.from.toFixed(1)}–${bin.to.toFixed(1)} · ${model.labels[0]}: ${bin.counts[0]} · ${model.labels[1]}: ${bin.counts[1]}`,
    y: area.top,
  }));
}

export function paintLatency(ctx, area, model, fraction) {
  const { rows, demo } = model;
  const ceiling = Math.max(4, Math.ceil(Math.max(...rows.map(row => row.value)) * 1.14 / 4) * 4);
  grid(ctx, area, ceiling, n => n.toFixed(0));
  const points = rows.map(row => ({
    x: area.left + (Math.log2(row.kib) - 2) / 14 * area.width,
    y: area.bottom - (row.value / ceiling) * area.height * fraction,
    text: row.text,
  }));
  const fill = ctx.createLinearGradient(0, area.top, 0, area.bottom);
  fill.addColorStop(0, "#8b9e8369");
  fill.addColorStop(1, "#8b9e8310");

  function trace() {
    ctx.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((point, i) => {
      if (demo) ctx.lineTo(point.x, points[i].y);
      ctx.lineTo(point.x, point.y);
    });
  }
  ctx.beginPath();
  trace();
  ctx.lineTo(area.right, area.bottom);
  ctx.lineTo(area.left, area.bottom);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.beginPath();
  trace();
  ctx.strokeStyle = colors.cream;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (demo && area.width > 290) {
    ctx.font = '11px "Golos Text", sans-serif';
    ctx.textAlign = "left";
    ctx.fillStyle = colors.text;
    ["L1", "L2", "L3", "RAM"].forEach((label, index) => {
      ctx.fillText(label, area.left + 9 + index * area.width / 4, area.top + 6);
    });
  }
  points.forEach((point, index) => {
    const row = rows[index];
    if (index === 0 || index === rows.length - 1 || (area.width > 270 && index % 2 === 0)) {
      xLabel(ctx, row.size, point.x, area);
    }
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2.5, 0, 2 * Math.PI);
    ctx.fillStyle = colors.cream;
    ctx.fill();
  });
  return points;
}

export function chart(canvas, painter, motionPreference) {
  const ctx = canvas.getContext("2d");
  const tooltip = canvas.nextElementSibling;
  let frame = 0;
  let model;
  let targets = [];

  function draw(fraction) {
    if (!ctx || !model) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * scale);
    const height = Math.round(rect.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const left = 33;
    const right = rect.width - 22;
    const top = 15;
    const bottom = rect.height - 25;
    if (right <= left || bottom <= top) return;
    targets = painter(ctx, { left, right, top, bottom, width: right - left, height: bottom - top }, model, fraction);
  }

  const observer = new ResizeObserver(() => {
    if (!frame) draw(1);
  });
  observer.observe(canvas);

  canvas.addEventListener("pointermove", event => {
    if (!targets.length || event.pointerType === "touch") return;
    const rect = canvas.getBoundingClientRect();
    const pointer = event.clientX - rect.left;
    const point = targets.reduce((closest, candidate) =>
      Math.abs(candidate.x - pointer) < Math.abs(closest.x - pointer) ? candidate : closest);
    tooltip.textContent = point.text;
    tooltip.hidden = false;
    tooltip.style.left = Math.max(0, Math.min(point.x - 16, rect.width - tooltip.offsetWidth)) + "px";
    tooltip.style.top = Math.max(0, point.y - 30) + "px";
  });
  canvas.addEventListener("pointerleave", () => { tooltip.hidden = true; });

  return {
    update(nextModel, delay = 0) {
      model = nextModel;
      tooltip.hidden = true;
      cancelAnimationFrame(frame);
      frame = 0;
      if (motionPreference.matches) {
        draw(1);
        return;
      }
      const start = performance.now() + delay;
      const animate = now => {
        const progress = Math.min(1, Math.max(0, (now - start) / 980));
        draw(1 - (1 - progress) ** 3);
        frame = progress < 1 ? requestAnimationFrame(animate) : 0;
      };
      frame = requestAnimationFrame(animate);
    },
  };
}
