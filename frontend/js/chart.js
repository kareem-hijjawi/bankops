// Step chart of the balance after each transaction.
// The API stores no dates, so the x axis is transaction order.
const NS = "http://www.w3.org/2000/svg";
const PAD = { top: 14, right: 12, bottom: 28, left: 64 };
let observer;

function el(name, attrs, parent, text) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

function niceTicks(min, max) {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((n) => n * power >= raw) * power;
  const ticks = [];
  const first = Math.floor(min / step);
  for (let i = first; i === first || ticks.at(-1) < max; i++) ticks.push(i * step);
  return ticks;
}

// points: [{ balance, title, value }], the first being the opening balance.
export function renderChart(host, points) {
  observer?.disconnect();
  host.replaceChildren();

  if (points.length < 2) {
    const empty = document.createElement("p");
    empty.className = "chart-empty";
    empty.textContent = "Your balance history appears here after the first transaction.";
    host.append(empty);
    return;
  }

  const svg = el("svg", { role: "img", tabindex: 0, "aria-labelledby": "chart-caption" }, host);
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  host.append(tip);

  let show = () => {};
  let active = points.length - 1;
  const hide = () => {
    tip.hidden = true;
    svg.querySelector(".hover")?.setAttribute("visibility", "hidden");
  };

  const draw = () => {
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    if (!width || !height) return;
    svg.replaceChildren();
    tip.hidden = true;

    const values = points.map((p) => p.balance);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const low = ticks[0];
    const high = ticks.at(-1);
    const x = (i) => PAD.left + (i / (points.length - 1)) * (width - PAD.left - PAD.right);
    const y = (v) => height - PAD.bottom - ((v - low) / (high - low)) * (height - PAD.top - PAD.bottom);
    const label = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 5 });

    for (const tick of ticks) {
      el("line", { class: "grid", x1: PAD.left, x2: width - PAD.right, y1: y(tick), y2: y(tick) }, svg);
      el("text", { x: PAD.left - 10, y: y(tick) + 4, "text-anchor": "end" }, svg, label.format(tick));
    }
    el("text", { x: PAD.left, y: height - 6 }, svg, points[0].title);
    el("text", { x: width - PAD.right, y: height - 6, "text-anchor": "end" }, svg, "Latest");

    const line = values.map((v, i) => (i ? `H${x(i)}V${y(v)}` : `M${x(0)} ${y(v)}`)).join("");
    el("path", { class: "area", d: `${line}V${y(low)}H${x(0)}Z` }, svg);
    el("path", { class: "series", d: line }, svg);
    const last = points.length - 1;
    el("circle", { class: "dot", cx: x(last), cy: y(values[last]), r: 5 }, svg);

    const hover = el("g", { class: "hover", visibility: "hidden" }, svg);
    const cross = el("line", { class: "cross", y1: PAD.top, y2: height - PAD.bottom }, hover);
    const dot = el("circle", { class: "dot", r: 5 }, hover);

    show = (i) => {
      active = i;
      hover.setAttribute("visibility", "visible");
      cross.setAttribute("x1", x(i));
      cross.setAttribute("x2", x(i));
      dot.setAttribute("cx", x(i));
      dot.setAttribute("cy", y(values[i]));
      const value = document.createElement("strong");
      value.textContent = points[i].value;
      tip.replaceChildren(value, points[i].title);
      tip.hidden = false;
      const left = x(i) > width / 2 ? x(i) - tip.offsetWidth - 12 : x(i) + 12;
      tip.style.left = `${Math.max(0, Math.min(left, width - tip.offsetWidth))}px`;
    };
  };

  svg.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const ratio = (event.clientX - box.left - PAD.left) / (box.width - PAD.left - PAD.right);
    show(Math.round(Math.max(0, Math.min(1, ratio)) * (points.length - 1)));
  });
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("blur", hide);
  svg.addEventListener("focus", () => show(active));
  svg.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    show(Math.max(0, Math.min(points.length - 1, active + step)));
  });

  observer = new ResizeObserver(draw);
  observer.observe(svg);
}
