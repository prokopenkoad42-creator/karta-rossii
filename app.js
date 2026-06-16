/* Интерактивная карта России — D3 + TopoJSON
   89 субъектов (вкл. Крым, Севастополь и регионы 2022 г.)
   Проекция: Albers Equal Area (Россия), антимеридиан исправлен в данных. */
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const DATA_URL = "data/regions.topojson";

  // Цвета федеральных округов
  const FD_COLORS = {
    "ЦФО": "#6f8fd0", "СЗФО": "#54b9a8", "ЮФО": "#e3a155", "СКФО": "#d98aa6",
    "ПФО": "#9a8ad2", "УФО": "#69c06a", "СФО": "#e6cb55", "ДФО": "#5cb0dd",
  };
  const FD_FULL = {
    "ЦФО": "Центральный", "СЗФО": "Северо-Западный", "ЮФО": "Южный", "СКФО": "Северо-Кавказский",
    "ПФО": "Приволжский", "УФО": "Уральский", "СФО": "Сибирский", "ДФО": "Дальневосточный",
  };
  const FD_ORDER = ["ЦФО", "СЗФО", "ЮФО", "СКФО", "ПФО", "УФО", "СФО", "ДФО"];
  const LAND_PLAIN = "#d4dde8";

  // Состояние
  const state = { fdColor: true, names: false, caps: false, showNew: false, mode: "regions", selected: null, t: d3.zoomIdentity };

  // DOM
  const svg = d3.select("#map");
  const tooltip = d3.select("#tooltip");
  const statusEl = d3.select("#status");
  const mapWrap = document.querySelector(".map-wrap");

  // Слои: g — зумируется (регионы + контур); overlay — поверх, без зума (подписи/столицы)
  const g = svg.append("g").attr("class", "zoom-layer");
  const gRegions = g.append("g").attr("class", "regions");
  const gOutlineHolder = g.append("g");
  const overlay = svg.append("g").attr("class", "overlay");
  const gCapDots = overlay.append("g").attr("class", "cap-dots");
  const gCapLabels = overlay.append("g").attr("class", "cap-labels");
  const gLabels = overlay.append("g").attr("class", "region-labels");

  const projection = d3.geoConicEqualArea().parallels([50, 70]).rotate([-100, 0]);
  const path = d3.geoPath(projection);

  let width = 0, height = 0;
  let features = [];
  let outline = null;
  let regionPaths = null;
  let outlinePath = null;

  const zoom = d3.zoom().scaleExtent([1, 14]).on("zoom", (ev) => {
    state.t = ev.transform;
    g.attr("transform", ev.transform);
    placeOverlays();
  });

  // ---------- Загрузка ----------
  // Данные могут быть встроены (window.RU_TOPO) — тогда сайт работает без сервера.
  if (window.RU_TOPO) {
    try { init(window.RU_TOPO); }
    catch (err) { statusEl.classed("is-hidden", false).text("Ошибка инициализации карты: " + err.message); }
  } else {
    fetch(DATA_URL)
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(init)
      .catch((err) => {
        statusEl.classed("is-hidden", false).text("Не удалось загрузить данные карты. Откройте через локальный сервер. (" + err.message + ")");
      });
  }

  function init(topo) {
    const obj = topo.objects.ru89;
    features = topojson.feature(topo, obj).features;
    outline = topojson.merge(topo, obj.geometries);

    features.sort((a, b) => a.properties.name.localeCompare(b.properties.name, "ru"));

    resize(); // задаёт размеры + проекцию

    // Контур страны
    outlinePath = gOutlineHolder.append("path").attr("class", "outline");

    // Регионы
    regionPaths = gRegions.selectAll("path").data(features, (d) => d.properties.id)
      .join("path")
      .attr("class", (d) => "region" + (d.properties.new2022 ? " is-new" : ""))
      .attr("data-id", (d) => d.properties.id)
      .on("mousemove", onHover)
      .on("mouseleave", onLeave)
      .on("click", (ev, d) => { ev.stopPropagation(); selectRegion(d, true); });

    // Подписи регионов
    gLabels.selectAll("text").data(features, (d) => d.properties.id)
      .join("text").attr("class", "region-label").text((d) => shortName(d.properties.name));

    // Столицы: точки + подписи
    gCapDots.selectAll("circle").data(features, (d) => d.properties.id)
      .join("circle").attr("class", "capital-dot").attr("r", 2.4);
    gCapLabels.selectAll("text").data(features, (d) => d.properties.id)
      .join("text").attr("class", "capital-label").attr("dx", 5).attr("dy", 3).text((d) => d.properties.capital);

    drawPaths();
    applyFill();
    applyToggles();

    svg.call(zoom).on("dblclick.zoom", null).on("click", () => selectRegion(null));

    buildSearch();
    buildLegend();
    bindControls();

    statusEl.classed("is-hidden", true);
  }

  // ---------- Отрисовка геометрии ----------
  function drawPaths() {
    if (regionPaths) regionPaths.attr("d", path);
    if (outlinePath) outlinePath.attr("d", path(outline));
    placeOverlays();
  }

  function placeOverlays() {
    const t = state.t;
    gLabels.selectAll("text").attr("transform", (d) => {
      const c = path.centroid(d);
      if (!c || isNaN(c[0])) return "translate(-9999,-9999)";
      const p = t.apply(c);
      return `translate(${p[0]},${p[1]})`;
    });
    const proj = (d) => projection([d.properties.clon, d.properties.clat]);
    gCapDots.selectAll("circle").attr("transform", (d) => {
      const p0 = proj(d); if (!p0) return "translate(-9999,-9999)";
      const p = t.apply(p0); return `translate(${p[0]},${p[1]})`;
    });
    gCapLabels.selectAll("text").attr("transform", (d) => {
      const p0 = proj(d); if (!p0) return "translate(-9999,-9999)";
      const p = t.apply(p0); return `translate(${p[0]},${p[1]})`;
    });
  }

  // ---------- Заливка / переключатели ----------
  function applyFill() {
    regionPaths.attr("fill", (d) => state.fdColor ? (FD_COLORS[d.properties.fd] || LAND_PLAIN) : LAND_PLAIN);
  }
  function applyToggles() {
    gLabels.attr("display", state.names ? null : "none");
    gCapDots.attr("display", state.caps ? null : "none");
    gCapLabels.attr("display", state.caps ? null : "none");
    svg.classed("show-new", state.showNew);
    svg.classed("mode-outline", state.mode === "outline");
  }

  // ---------- Взаимодействие ----------
  function onHover(ev, d) {
    const p = d.properties;
    tooltip.attr("hidden", null).html(`<b>${p.name}</b><small>${p.capital === p.name ? "город федерального значения" : "центр: " + p.capital}</small>`);
    const r = mapWrap.getBoundingClientRect();
    tooltip.style("left", (ev.clientX - r.left) + "px").style("top", (ev.clientY - r.top) + "px");
  }
  function onLeave() { tooltip.attr("hidden", true); }

  function selectRegion(d, fly) {
    state.selected = d ? d.properties.id : null;
    regionPaths.classed("is-selected", (x) => d && x.properties.id === d.properties.id);
    const info = d3.select("#info");
    if (!d) { info.attr("hidden", true); return; }
    const p = d.properties;
    d3.select("#info-name").text(p.name_full);
    d3.select("#info-type").text(p.type);
    d3.select("#info-capital").text(p.capital);
    d3.select("#info-fd").text(p.fd + " — " + p.fd_full);
    d3.select("#info-badge").attr("hidden", p.new2022 ? null : true);
    info.attr("hidden", null);
    if (fly) flyTo(d);
  }

  function flyTo(d) {
    const b = path.bounds(d);
    const dx = b[1][0] - b[0][0], dy = b[1][1] - b[0][1];
    const cx = (b[0][0] + b[1][0]) / 2, cy = (b[0][1] + b[1][1]) / 2;
    const k = Math.max(1, Math.min(14, 0.85 / Math.max(dx / width, dy / height)));
    const tx = width / 2 - k * cx, ty = height / 2 - k * cy;
    svg.transition().duration(650).call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
  }

  // ---------- Поиск ----------
  function buildSearch() {
    const dl = document.getElementById("regions-list");
    dl.innerHTML = "";
    features.forEach((d) => { const o = document.createElement("option"); o.value = d.properties.name; dl.appendChild(o); });
    const input = document.getElementById("search");
    input.addEventListener("change", () => {
      const v = input.value.trim().toLowerCase();
      const f = features.find((d) => d.properties.name.toLowerCase() === v) ||
                features.find((d) => d.properties.name.toLowerCase().includes(v) && v.length > 1);
      if (f) { selectRegion(f, true); input.blur(); closeSidebar(); }
    });
  }

  // ---------- Легенда ----------
  function buildLegend() {
    const el = d3.select("#legend");
    el.html("");
    if (state.fdColor) {
      FD_ORDER.forEach((k) => {
        const it = el.append("div").attr("class", "legend__item");
        it.append("span").attr("class", "legend__sw").style("background", FD_COLORS[k]);
        it.append("span").text(k);
      });
    } else {
      const it = el.append("div").attr("class", "legend__item");
      it.append("span").attr("class", "legend__sw").style("background", LAND_PLAIN);
      it.append("span").text("Субъект РФ");
    }
  }

  // ---------- Управление ----------
  function bindControls() {
    d3.selectAll(".seg__btn").on("click", function () {
      const m = this.getAttribute("data-mode");
      state.mode = m;
      d3.selectAll(".seg__btn").classed("is-active", false).attr("aria-checked", "false");
      d3.select(this).classed("is-active", true).attr("aria-checked", "true");
      applyToggles();
    });
    document.getElementById("t-fd").addEventListener("change", (e) => { state.fdColor = e.target.checked; applyFill(); buildLegend(); });
    document.getElementById("t-names").addEventListener("change", (e) => { state.names = e.target.checked; applyToggles(); });
    document.getElementById("t-caps").addEventListener("change", (e) => { state.caps = e.target.checked; applyToggles(); });
    document.getElementById("t-new").addEventListener("change", (e) => { state.showNew = e.target.checked; applyToggles(); });

    document.getElementById("reset").addEventListener("click", () => {
      svg.transition().duration(500).call(zoom.transform, d3.zoomIdentity);
      selectRegion(null);
    });
    document.getElementById("export").addEventListener("click", exportPNG);
    document.getElementById("info-close").addEventListener("click", () => selectRegion(null));
    document.getElementById("zoom-in").addEventListener("click", () => svg.transition().duration(250).call(zoom.scaleBy, 1.6));
    document.getElementById("zoom-out").addEventListener("click", () => svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.6));

    const tgl = document.getElementById("sidebar-toggle");
    if (tgl) tgl.addEventListener("click", () => document.getElementById("sidebar").classList.toggle("is-open"));

    window.addEventListener("resize", debounce(() => { resize(); drawPaths(); }, 150));
  }
  function closeSidebar() { document.getElementById("sidebar").classList.remove("is-open"); }

  // ---------- Размеры ----------
  function resize() {
    width = mapWrap.clientWidth;
    height = mapWrap.clientHeight;
    svg.attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height);
    const pad = Math.max(12, Math.min(width, height) * 0.03);
    projection.fitExtent([[pad, pad], [width - pad, height - pad]], { type: "FeatureCollection", features: features });
    // сброс зума к исходному виду при ресайзе
    state.t = d3.zoomIdentity;
    g.attr("transform", null);
    svg.call(zoom.transform, d3.zoomIdentity);
  }

  // ---------- Экспорт PNG ----------
  const EXPORT_CSS = `
    .region{stroke:#fff;stroke-width:.6px;stroke-linejoin:round;vector-effect:non-scaling-stroke;}
    .region.is-selected{fill:#2563eb;}
    .show-new .region.is-new{stroke:#e4572e;stroke-width:1.6px;}
    .outline{fill:none;stroke:#93a4b8;stroke-width:1px;stroke-linejoin:round;vector-effect:non-scaling-stroke;}
    .mode-outline .region{fill:#dfe7f0;stroke:none;}
    .mode-outline .outline{stroke:#46586c;stroke-width:1.4px;}
    .region-label{font:600 9px -apple-system,Segoe UI,Roboto,Arial,sans-serif;fill:#33414f;text-anchor:middle;paint-order:stroke;stroke:#fff;stroke-width:2px;stroke-linejoin:round;}
    .capital-dot{fill:#c0392b;stroke:#fff;stroke-width:.8px;}
    .capital-label{font:600 8.5px -apple-system,Segoe UI,Roboto,Arial,sans-serif;fill:#7a2018;text-anchor:start;paint-order:stroke;stroke:#fff;stroke-width:2px;stroke-linejoin:round;}
  `;

  function exportPNG() {
    const scale = 2;
    const node = svg.node().cloneNode(true);
    node.setAttribute("xmlns", SVG_NS);
    node.setAttribute("width", width);
    node.setAttribute("height", height);
    node.setAttribute("viewBox", `0 0 ${width} ${height}`);
    // фон + стили
    const style = document.createElementNS(SVG_NS, "style");
    style.textContent = EXPORT_CSS;
    const bg = document.createElementNS(SVG_NS, "rect");
    bg.setAttribute("width", width); bg.setAttribute("height", height); bg.setAttribute("fill", "#eaf1f8");
    node.insertBefore(bg, node.firstChild);
    node.insertBefore(style, node.firstChild);
    // классы режимов на корне (cloneNode копирует, но подстрахуемся)
    node.setAttribute("class", svg.attr("class") || "");

    const xml = new XMLSerializer().serializeToString(node);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        const a = document.createElement("a");
        a.download = "karta-rossii.png";
        a.href = URL.createObjectURL(blob);
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      }, "image/png");
    };
    img.onerror = () => { URL.revokeObjectURL(url); alert("Не удалось сформировать PNG."); };
    img.src = url;
  }

  // ---------- Утилиты ----------
  function shortName(n) { return n.replace(" область", " обл.").replace("Республика ", ""); }
  function debounce(fn, ms) { let t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
})();
