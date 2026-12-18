const state = {
  data: null,
  map: null,
  markers: [],
  selectedLotId: null,
  pavementLayer: null,
  pavementIndex: null,
  pavementLayers: {}
};

const els = {
  stats: document.querySelector("#streetStats"),
  latest: document.querySelector("#latestStreetCard"),
  featureSummary: document.querySelector("#featureSummary"),
  progressFill: document.querySelector("#progressFill"),
  progressText: document.querySelector("#progressText"),
  search: document.querySelector("#streetSearch"),
  searchResults: document.querySelector("#streetSearchResults"),
  entries: document.querySelector("#streetEntries")
};
const pavementToggle = document.querySelector("#officialPavementToggle");
const pavementYear = document.querySelector("#officialPavementYear");
const pavementSummary = document.querySelector("#officialPavementSummary");

fetch("results/street_quality.json")
  .then((response) => response.json())
  .then((data) => {
    state.data = data;
    state.selectedLotId = data.parcels[0]?.lot_id || null;
    render(data);
  })
  .catch((error) => {
    els.entries.innerHTML = `<article class="entry-card loading-card">Street Quality data could not be loaded: ${escapeHtml(error.message)}</article>`;
  });

function render(data) {
  renderStats(data);
  renderLatest(data.parcels[0]);
  renderFeatureSummary(data);
  renderSearchResults(data.parcels);
  renderEntries(data.parcels);
  renderMap(data.parcels);
  loadPavementRatings();
  els.search.addEventListener("input", () => {
    const query = els.search.value.trim().toLowerCase();
    const filtered = data.parcels.filter((parcel) => {
      return `${parcel.address || ""} ${parcel.lot_id || ""}`.toLowerCase().includes(query);
    });
    renderSearchResults(filtered);
    renderEntries(filtered.length ? filtered : data.parcels);
  });
}

function loadPavementRatings() {
  fetch("results/road_ratings_index.json")
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((index) => {
      state.pavementIndex = index;
      renderRatingVisualizations(index);
      const years = index.years.map((item) => item.year);
      pavementYear.innerHTML = years.map((year) => `<option value="${year}">${year}</option>`).join("");
      pavementYear.disabled = years.length === 0;
      if (years.includes(2025)) pavementYear.value = "2025";
      else if (years.length) pavementYear.value = String(years[0]);
      updatePavementLayer(false);
    })
    .catch((error) => {
      pavementToggle.disabled = true;
      pavementYear.disabled = true;
      pavementToggle.parentElement.textContent = `Road rating data unavailable (${error.message})`;
    });
  pavementToggle.addEventListener("change", () => updatePavementLayer(pavementToggle.checked));
  pavementYear.addEventListener("change", () => updatePavementLayer(pavementToggle.checked));
}

function renderRatingVisualizations(index) {
  const editions = index.years.flatMap((edition) => edition.sources.map((source) => ({ ...source, year: edition.year })));
  const chartEditions = editions.filter((item) => !item.duplicate_of);
  renderRatingTrend(chartEditions);
  renderRatingMix(chartEditions);
}

function renderRatingTrend(editions) {
  const colors = {
    "City archive": "#28634a",
    "SMTC": "#f76900",
    "City portal": "#2474a6",
    "City 2021 layer": "#7651a8"
  };
  const legend = document.querySelector("#ratingTrendLegend");
  legend.innerHTML = Object.entries(colors).map(([name, color]) => `<span><i style="background:${color}"></i>${escapeHtml(name)}</span>`).join("");

  const groups = new Map();
  editions.filter((item) => item.mean_rating !== null && item.mean_rating !== undefined).forEach((item) => {
    const group = ratingSeries(item.source_key);
    groups.set(group, [...(groups.get(group) || []), item]);
  });
  const width = 900;
  const height = 320;
  const left = 55;
  const right = 25;
  const top = 22;
  const bottom = 45;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const x = (year) => left + ((year - 2000) / 25) * plotWidth;
  const y = (rating) => top + ((10 - rating) / 10) * plotHeight;
  const parts = [`<svg class="rating-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Average road rating by source and year, excluding unrated scores">`];
  for (let tick = 0; tick <= 10; tick += 2) {
    const py = y(tick);
    parts.push(`<line x1="${left}" y1="${py}" x2="${width - right}" y2="${py}" stroke="#dce1e4" stroke-width="1"/>`);
    parts.push(`<text x="${left - 12}" y="${py + 4}" text-anchor="end">${tick}</text>`);
  }
  [2000, 2005, 2010, 2015, 2020, 2025].forEach((year) => {
    const px = x(year);
    parts.push(`<line x1="${px}" y1="${top}" x2="${px}" y2="${height - bottom}" stroke="#edf0f2" stroke-width="1"/>`);
    parts.push(`<text x="${px}" y="${height - 15}" text-anchor="middle">${year}</text>`);
  });
  parts.push(`<text x="16" y="${top + plotHeight / 2}" text-anchor="middle" transform="rotate(-90 16 ${top + plotHeight / 2})">Mean score</text>`);
  for (const [name, rows] of groups) {
    rows.sort((a, b) => a.year - b.year);
    const color = colors[name];
    if (rows.length > 1) {
      const points = rows.map((row) => `${x(row.year)},${y(row.mean_rating)}`).join(" ");
      const dash = name === "City portal" ? ` stroke-dasharray="7 5"` : "";
      parts.push(`<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3"${dash}/>`);
    }
    rows.forEach((row) => {
      const title = `${row.title} ${row.year}: mean ${Number(row.mean_rating).toFixed(2)} from ${row.rated_count.toLocaleString()} rated records`;
      parts.push(`<circle cx="${x(row.year)}" cy="${y(row.mean_rating)}" r="5" fill="${color}"><title>${escapeHtml(title)}</title></circle>`);
    });
  }
  parts.push("</svg>");
  document.querySelector("#ratingTrendChart").innerHTML = parts.join("");
}

function renderRatingMix(editions) {
  const bands = [
    { key: "1-5", label: "1–5", color: "#d64545" },
    { key: "6", label: "6", color: "#e8a52b" },
    { key: "7-8", label: "7–8", color: "#4e9b69" },
    { key: "9-10", label: "9–10", color: "#167c80" },
    { key: "0", label: "0 / unrated", color: "#8b9298" }
  ];
  document.querySelector("#ratingMixLegend").innerHTML = bands.map((band) => `<span><i style="background:${band.color}"></i>${band.label}</span>`).join("");
  const rows = [...editions].sort((a, b) => a.year - b.year || a.source_key.localeCompare(b.source_key));
  const width = 980;
  const rowHeight = 24;
  const height = Math.max(80, rows.length * rowHeight + 30);
  const labelWidth = 210;
  const barWidth = width - labelWidth - 45;
  const parts = [`<svg class="rating-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Share of records in rating score bands by source edition">`];
  rows.forEach((row, index) => {
    const py = 20 + index * rowHeight;
    const sourceLabel = ratingSource(row.source_key);
    parts.push(`<text x="0" y="${py + 12}">${row.year} · ${escapeHtml(sourceLabel)}</text>`);
    let offset = 0;
    const counts = row.score_bands || {};
    bands.forEach((band) => {
      const count = Number(counts[band.key] || 0);
      if (!count || !row.count) return;
      const segmentWidth = (count / row.count) * barWidth;
      const pct = (count / row.count * 100).toFixed(1);
      parts.push(`<rect x="${labelWidth + offset}" y="${py}" width="${segmentWidth}" height="15" fill="${band.color}"><title>${escapeHtml(row.title)} ${row.year} · ${band.label}: ${count.toLocaleString()} (${pct}%)</title></rect>`);
      offset += segmentWidth;
    });
    const scored = bands.reduce((sum, band) => sum + Number(counts[band.key] || 0), 0);
    const missing = Math.max(0, row.count - scored);
    if (missing) {
      const segmentWidth = (missing / row.count) * barWidth;
      parts.push(`<rect x="${labelWidth + offset}" y="${py}" width="${segmentWidth}" height="15" fill="#d8dde0"><title>${escapeHtml(row.title)} ${row.year} · no score: ${missing.toLocaleString()}</title></rect>`);
    }
  });
  parts.push("</svg>");
  document.querySelector("#ratingMixChart").innerHTML = parts.join("");
}

function ratingSeries(sourceKey) {
  if (sourceKey.startsWith("city-legacy-")) return "City archive";
  if (sourceKey.startsWith("smtc-")) return "SMTC";
  if (sourceKey === "city-2021") return "City 2021 layer";
  return "City portal";
}

function ratingSource(sourceKey) {
  if (sourceKey.startsWith("city-legacy-")) return "City archive";
  if (sourceKey.startsWith("smtc-")) return "SMTC";
  if (sourceKey === "city-2021") return "City 2021 layer";
  return "City layer";
}

function updatePavementLayer(fitToLayer) {
  if (!state.pavementIndex || !state.map) return;
  if (state.pavementLayer) state.map.removeLayer(state.pavementLayer);
  const year = Number(pavementYear.value);
  const edition = state.pavementIndex.years.find((item) => item.year === year);
  if (!edition) return;
  const sourceLabels = edition.sources.map((source) => source.duplicate_of
    ? `${source.title} duplicates ${source.duplicate_of}`
    : `${source.title} (${source.count.toLocaleString()} records)`).join("; ");
  pavementSummary.textContent = `${year}: ${edition.count.toLocaleString()} source rows, ${edition.map_feature_count.toLocaleString()} distinct map features. ${sourceLabels}`;
  state.pavementLayer = state.pavementLayers[year];
  if (!state.pavementLayer && !pavementToggle.checked) return;
  if (!state.pavementLayer) {
    pavementSummary.textContent = `${year}: loading ${edition.count.toLocaleString()} rating records...`;
    fetch(`results/${edition.file}`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((geojson) => {
        if (Number(pavementYear.value) !== year) return;
        state.pavementLayer = createPavementLayer(geojson, year);
        state.pavementLayers[year] = state.pavementLayer;
        showPavementLayer(fitToLayer);
      })
      .catch((error) => {
        pavementSummary.textContent = `${year} road rating data could not be loaded: ${error.message}`;
      });
    return;
  }
  showPavementLayer(fitToLayer);
}

function createPavementLayer(geojson, year) {
  return L.geoJSON(geojson, {
    style: (feature) => ({ color: ratingColor(feature.properties?.rating), weight: 5, opacity: 0.8 }),
    onEachFeature: (feature, layer) => {
      const p = feature.properties || {};
      const segment = [p.segment_start, p.segment_end].filter(Boolean).join(" to ");
      layer.bindPopup(`<strong>${escapeHtml(p.street_name || "Road segment")}</strong><p>${escapeHtml(p.source_title || `Road ratings ${year}`)}: ${escapeHtml(p.rating ?? "unrated")}${p.rating_category ? ` (${escapeHtml(p.rating_category)})` : ""}</p>${segment ? `<small>${escapeHtml(segment)}</small>` : ""}`);
    }
  });
}

function showPavementLayer(fitToLayer) {
  if (pavementToggle.checked) {
    state.pavementLayer.addTo(state.map);
    if (fitToLayer) {
      const bounds = state.pavementLayer.getBounds();
      if (bounds.isValid()) state.map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
    }
  }
}

function ratingColor(value) {
  const rating = Number(value);
  if (rating === 0 || !Number.isFinite(rating)) return "#777777";
  if (rating <= 3) return "#9d1c20";
  if (rating <= 5) return "#d64545";
  if (rating === 6) return "#e8a52b";
  if (rating <= 8) return "#4e9b69";
  return "#167c80";
}

function renderStats(data) {
  const findings = data.totals.objects + data.totals.issues;
  els.stats.innerHTML = `
    <div><strong>${data.totals.images}</strong><span>street-facing views</span></div>
    <div><strong>${findings}</strong><span>cataloged findings</span></div>
    <div><strong>${data.totals.issues}</strong><span>issue boxes</span></div>
  `;
  const analyzed = data.images.filter((image) => image.summary).length;
  const pct = data.totals.images ? Math.round((analyzed / data.totals.images) * 100) : 0;
  els.progressFill.style.width = `${pct}%`;
  els.progressText.innerHTML = `<strong>${analyzed}</strong> of <strong>${data.totals.images}</strong> captured street-facing images analyzed.`;
}

function renderLatest(parcel) {
  if (!parcel) return;
  els.latest.innerHTML = `
    <span>Latest street edge</span>
    <h2>${escapeHtml(titleCase(parcel.address || parcel.lot_id))}</h2>
    <p>${escapeHtml(parcel.summary || "Street-facing captures are ready for review.")}</p>
    <div class="mini-meta">
      <div><strong>${parcel.image_count}</strong><small>views</small></div>
      <div><strong>${parcel.issue_count}</strong><small>issues</small></div>
    </div>
    <p class="sample-note">Generated from the Property Atlas SQLite database and OpenStreetMap-derived street headings.</p>
    <a href="#entries">Review street views</a>
  `;
}

function renderFeatureSummary(data) {
  const counts = new Map();
  data.images.forEach((image) => {
    [...image.objects, ...image.issues].forEach((item) => {
      const label = item.label || item.category;
      if (label) counts.set(label, (counts.get(label) || 0) + 1);
    });
  });
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  els.featureSummary.innerHTML = top.length
    ? top.map(([label, count]) => `<label><input type="checkbox" checked disabled> ${humanLabel(label)} (${count})</label>`).join("")
    : `<label><input type="checkbox" checked disabled> No analyzed features yet</label>`;
}

function renderSearchResults(parcels) {
  els.searchResults.innerHTML = parcels.map((parcel) => `
    <button type="button" class="street-list-button ${parcel.lot_id === state.selectedLotId ? "is-active" : ""}" data-lot-id="${escapeAttr(parcel.lot_id)}">
      <span>${escapeHtml(parcel.address || parcel.lot_id)}</span>
      <small>${escapeHtml(parcel.lot_id)} · ${parcel.image_count} views · ${parcel.issue_count} issues</small>
    </button>
  `).join("") || `<p class="search-empty">No matching captured streets.</p>`;
  els.searchResults.querySelectorAll("button[data-lot-id]").forEach((button) => {
    button.addEventListener("click", () => selectParcel(button.dataset.lotId));
  });
}

function renderEntries(parcels) {
  const images = parcels.flatMap((parcel) => parcel.images.map((image) => ({ ...image, parcel })));
  els.entries.innerHTML = images.map(renderImageCard).join("") || `<article class="entry-card loading-card">No street-facing captures found yet.</article>`;
}

function renderImageCard(image) {
  const issueBoxes = image.issues.slice(0, 4).map((item) => renderBox(item, "issue")).join("");
  const objectBoxes = image.objects.slice(0, 3).map((item) => renderBox(item, "object")).join("");
  const heading = Math.round(Number(image.heading || 0));
  return `
    <article class="entry-card">
      <div class="street-image-wrap">
        <img src="${escapeAttr(image.image_path)}" alt="Street-facing view for ${escapeAttr(image.address || image.lot_id)}">
        ${issueBoxes}${objectBoxes}
      </div>
      <div class="entry-body">
        <span class="direction-pill">Heading ${heading}&deg;</span>
        <h3>${escapeHtml(titleCase(image.address || image.lot_id))}</h3>
        <p>${escapeHtml(image.summary || "Analysis pending for this street-facing capture.")}</p>
        <div class="flag-row">
          <span>Street quality: ${score(image.street_quality)}</span>
          <span>Sidewalk quality: ${score(image.sidewalk_quality)}</span>
          <span>${image.issues.length} issue boxes</span>
          <span>${image.objects.length} objects</span>
        </div>
        <a href="results/">Open exported records</a>
      </div>
    </article>
  `;
}

function renderBox(item, kind) {
  const xmin = item.bbox_xmin;
  const ymin = item.bbox_ymin;
  const xmax = item.bbox_xmax;
  const ymax = item.bbox_ymax;
  if ([xmin, ymin, xmax, ymax].some((value) => value === null || value === undefined || Number.isNaN(Number(value)))) return "";
  const label = item.label || item.category || kind;
  return `<span class="annotation-box ${kind}" style="left:${xmin * 100}%;top:${ymin * 100}%;width:${(xmax - xmin) * 100}%;height:${(ymax - ymin) * 100}%;"><span>${escapeHtml(humanLabel(label))}</span></span>`;
}

function renderMap(parcels) {
  const first = parcels.find((parcel) => parcel.lat && parcel.lon);
  state.map = L.map("streetMap", { scrollWheelZoom: false }).setView(first ? [first.lat, first.lon] : [43.0481, -76.1474], first ? 16 : 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(state.map);
  parcels.forEach(addParcelToMap);
  const bounds = state.markers.map((marker) => marker.getLatLng());
  if (bounds.length > 1) state.map.fitBounds(bounds, { padding: [40, 40] });
}

function addParcelToMap(parcel) {
  if (!parcel.lat || !parcel.lon) return;
  const marker = L.circleMarker([parcel.lat, parcel.lon], {
    radius: 9,
    color: "#08111f",
    weight: 2,
    fillColor: "#f76900",
    fillOpacity: 0.95
  }).addTo(state.map);
  marker.bindPopup(`<div class="map-popup"><strong>${escapeHtml(parcel.address || parcel.lot_id)}</strong><span>${escapeHtml(parcel.lot_id)}</span><p>${parcel.image_count} street views · ${parcel.issue_count} issues</p><a href="#entries">View captures</a></div>`);
  marker.on("click", () => selectParcel(parcel.lot_id));
  state.markers.push(marker);
  parcel.images.forEach((image) => addHeadingRay(parcel, image.heading));
}

function addHeadingRay(parcel, heading) {
  const end = endpoint(parcel.lat, parcel.lon, Number(heading || 0), 85);
  L.polyline([[parcel.lat, parcel.lon], end], {
    color: heading > 180 ? "#f76900" : "#28634a",
    weight: 5,
    opacity: 0.75
  }).addTo(state.map).bindTooltip(`${Math.round(heading)}&deg; Street View heading`);
}

function selectParcel(lotId) {
  state.selectedLotId = lotId;
  const parcel = state.data.parcels.find((item) => item.lot_id === lotId);
  if (!parcel) return;
  renderLatest(parcel);
  renderSearchResults(state.data.parcels);
  renderEntries([parcel]);
  if (parcel.lat && parcel.lon) state.map.setView([parcel.lat, parcel.lon], 17);
  document.querySelector("#entries").scrollIntoView({ behavior: "smooth", block: "start" });
}

function endpoint(lat, lon, heading, meters) {
  const radians = heading * Math.PI / 180;
  const dLat = Math.cos(radians) * meters / 111320;
  const dLon = Math.sin(radians) * meters / (111320 * Math.cos(lat * Math.PI / 180));
  return [lat + dLat, lon + dLon];
}

function score(value) {
  return value ? `${value}/5` : "pending";
}

function humanLabel(value) {
  return String(value || "").replace(/_/g, " ");
}

function titleCase(value) {
  return String(value || "").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function escapeAttr(value) {
  return escapeHtml(value);
}
