"use strict";

/* ------------------------------------------------------------------ */
/* Utilitaires                                                         */
/* ------------------------------------------------------------------ */

const fmt = new Intl.NumberFormat("fr-FR");
const fmt1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const fmt2 = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const SOBER_BLOC_COLORS = {
  Gauche: "#a92424",
  Centre: "#c98a1e",
  Droite: "#1f57ac",
  "Extrême droite": "#4a2a12",
  Gouvernement: "#5f5b54",
  Autres: "#9a948a",
  Tous: "#1f1e1b",
};

const PUNK_BLOC_COLORS = {
  Gauche: "#e6007e",
  Centre: "#ffeb00",
  Droite: "#0057ff",
  "Extrême droite": "#330033",
  Gouvernement: "#4d4d4d",
  Autres: "#8a8a00",
  Tous: "#0b0b0b",
};

const BLOC_COLORS = { ...SOBER_BLOC_COLORS };

function applyThemePalette() {
  Object.assign(
    BLOC_COLORS,
    document.documentElement.dataset.theme === "punk"
      ? PUNK_BLOC_COLORS
      : SOBER_BLOC_COLORS,
  );
}

applyThemePalette();

const PAGE_SIZE = 50;
const SMALL_GROUP_THRESHOLD = 1000;
const BLOC_ORDER = [
  "Gauche",
  "Centre",
  "Droite",
  "Extrême droite",
  "Gouvernement",
  "Autres",
];

const PLOT_CONFIG = {
  responsive: true,
  displayModeBar: false,
  scrollZoom: false,
};

const BASE_LAYOUT = {
  font: {
    family:
      'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    size: 12,
    color: "#1f1e1b",
  },
  paper_bgcolor: "rgba(0,0,0,0)",
  plot_bgcolor: "rgba(0,0,0,0)",
  margin: { l: 50, r: 20, t: 20, b: 40 },
  hoverlabel: {
    bgcolor: "#fffdf8",
    bordercolor: "#ddd6ca",
    font: { color: "#1f1e1b", size: 12 },
  },
  xaxis: {
    gridcolor: "#e8e1d6",
    zerolinecolor: "#d7cfc2",
    linecolor: "#c7bdad",
    tickcolor: "#c7bdad",
  },
  yaxis: {
    gridcolor: "#e8e1d6",
    zerolinecolor: "#d7cfc2",
    linecolor: "#c7bdad",
    tickcolor: "#c7bdad",
  },
};

const state = {
  meta: null,
  chronologie: null,
  groupes: null,
  orateurs: null,
  themes: null,
  labels: null,
  interventions: null,
  filtered: [],
  page: 0,
  speakerById: new Map(),
};

function $(selector, root = document) {
  return root.querySelector(selector);
}

function $$(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char];
  });
}

function norm(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function pct(value) {
  return `${fmt1.format(value)} %`;
}

function formatDate(iso) {
  if (!iso) return "";
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

function formatLongDate(iso) {
  if (!iso) return "date inconnue";
  try {
    return new Date(iso).toLocaleDateString("fr-FR", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

function layout(extra = {}) {
  return {
    ...BASE_LAYOUT,
    ...extra,
    xaxis: { ...BASE_LAYOUT.xaxis, ...(extra.xaxis || {}) },
    yaxis: { ...BASE_LAYOUT.yaxis, ...(extra.yaxis || {}) },
    margin: { ...BASE_LAYOUT.margin, ...(extra.margin || {}) },
  };
}

function plot(element, traces, extraLayout = {}) {
  if (!element) return;
  if (!window.Plotly) {
    element.innerHTML =
      '<p class="small-note">Le moteur de graphiques n’a pas pu être chargé.</p>';
    return;
  }
  window.Plotly.react(element, traces, layout(extraLayout), PLOT_CONFIG);
}

async function loadJSON(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Impossible de charger ${path} (${response.status})`);
  }
  return response.json();
}

async function loadJSONL(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Impossible de charger ${path} (${response.status})`);
  }
  const text = await response.text();
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (error) {
        console.warn(`Ligne JSONL invalide ${index + 1}`, error);
        return null;
      }
    })
    .filter(Boolean);
}

function initFooter(meta) {
  if (!meta) return;
  const version = $("#footer-version");
  const date = $("#footer-date");
  if (version) version.textContent = meta.version || "v1";
  if (date) date.textContent = formatLongDate(meta.generated_at);
}

function refreshThemeCharts() {
  if (document.body.dataset.page !== "index" || !state.groupes) return;
  renderTimeline($("#timeline-leg")?.value || "all");
  renderGroupes();
  renderOrateurs();
  renderThemes();
}

function initThemeToggle() {
  const button = $("#theme-toggle");
  if (!button) return;
  const label = button.querySelector(".theme-toggle-label");

  const sync = () => {
    const punk = document.documentElement.dataset.theme === "punk";
    button.setAttribute("aria-pressed", String(punk));
    button.setAttribute(
      "aria-label",
      punk ? "Quitter la campagne punk" : "Lancer la campagne punk",
    );
    if (label) label.textContent = punk ? "Campagne sobre" : "Campagne punk";
  };

  sync();
  button.addEventListener("click", () => {
    const next =
      document.documentElement.dataset.theme === "punk" ? "sobre" : "punk";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("repu-theme", next);
    } catch {
      /* stockage indisponible : le thème reste actif pour la session */
    }
    applyThemePalette();
    sync();
    refreshThemeCharts();
  });
}

function groupLabel(raw) {
  return state.labels?.groupes?.[raw]?.public || raw || "Non renseigné";
}

function themeLabel(raw) {
  const found = state.themes?.niveau1?.find((theme) => theme.id === raw);
  return (
    found?.label_public ||
    state.labels?.themes_niveau1?.[raw]?.public ||
    raw ||
    "Non classé"
  );
}

function showError(error) {
  console.error(error);
  const message =
    "Les données n’ont pas pu être chargées. Ouvrez le site via un petit serveur local (par exemple <code>python -m http.server -d site</code>) plutôt qu’en double-cliquant sur le fichier HTML.";
  $$(".chart").forEach((element) => {
    element.innerHTML = `<p class="small-note">${message}</p>`;
  });
  const kpis = $("#kpis");
  if (kpis) kpis.innerHTML = `<div class="kpi"><span class="kpi-note">${message}</span></div>`;
  const result = $("#result-count");
  if (result) result.textContent = "Données indisponibles.";
}

/* ------------------------------------------------------------------ */
/* Dialog orateur                                                      */
/* ------------------------------------------------------------------ */

function speakerDialogHTML(speaker, options = {}) {
  const themes = (speaker.top_themes || [])
    .map(
      (theme) =>
        `<li><span class="rank-name">${esc(theme.label_public)}</span> <span class="rank-meta">${fmt.format(theme.n)} mention${theme.n > 1 ? "s" : ""}</span></li>`,
    )
    .join("");

  const snippets = (options.snippets || [])
    .map(
      (row) => `
        <blockquote class="snippet">
          ${esc(row.snippet)}
          <span class="snippet-meta">${formatDate(row.date)} · ${esc(row.theme_public)}</span>
        </blockquote>`,
    )
    .join("");

  const link = options.link
    ? `<p><a href="explorer.html?orateur_id=${encodeURIComponent(speaker.id)}">Voir ses interventions dans l’explorateur</a></p>`
    : "";

  return `
    <div class="speaker-head">
      <h2>${esc(speaker.nom)}</h2>
      <p class="speaker-meta">
        ${esc(speaker.label_groupe)}
        ${speaker.departement ? ` · ${esc(speaker.departement)}` : ""}
        · 15e : ${fmt.format(speaker.n_leg15)} · 16e : ${fmt.format(speaker.n_leg16)}
      </p>
    </div>

    <div class="speaker-kpis">
      <div class="speaker-kpi">
        <span class="label">Interventions</span>
        <span class="value">${fmt.format(speaker.n_interv)}</span>
        <span class="note">${fmt.format(speaker.n_avec)} avec mention</span>
      </div>
      <div class="speaker-kpi">
        <span class="label">Taux</span>
        <span class="value">${pct(speaker.taux)}</span>
        <span class="note">IC 95 % : ${pct(speaker.taux_ci_low)} – ${pct(speaker.taux_ci_high)}</span>
      </div>
      <div class="speaker-kpi">
        <span class="label">Occurrences</span>
        <span class="value">${fmt.format(speaker.n_occ)}</span>
        <span class="note">${fmt1.format(speaker.mentions_10000_mots)} pour 10 000 mots # TODO : pas bon (clean vs brut carac vs mots)</span>
      </div>
    </div>

    <h3>Chronologie de ses mentions</h3>
    <div class="speaker-chart" id="speaker-timeline"></div>

    <h3>Thèmes dominants</h3>
    ${
      themes
        ? `<ul class="rank-list">${themes}</ul>`
        : '<p class="small-note">Pas de thème dominant renseigné.</p>'
    }

    ${snippets ? `<h3>Extraits</h3>${snippets}` : ""}
    ${link}
  `;
}

function renderSpeakerTimeline(speaker) {
  const element = $("#speaker-timeline");
  if (!element) return;
  const timeline = speaker.timeline || [];
  if (!timeline.length) {
    element.innerHTML =
      '<p class="small-note">Aucune mention datée pour cet orateur.</p>';
    return;
  }
  const x = timeline.map((point) => `${point.mois}-01`);
  const y = timeline.map((point) => point.n);
  plot(
    element,
    [
      {
        type: "bar",
        x,
        y,
        marker: { color: "#8c1d1d", opacity: 0.85 },
        hovertemplate: "%{x|%Y-%m}<br>%{y} mention(s)<extra></extra>",
      },
    ],
    {
      height: 180,
      margin: { l: 34, r: 10, t: 10, b: 30 },
      xaxis: { type: "date", tickformat: "%Y", dtick: "M12" },
      yaxis: { title: "" },
      bargap: 0.2,
    },
  );
}

function openSpeaker(speaker, options = {}) {
  const dialog = $("#speaker-dialog");
  if (!dialog || !speaker) return;

  const snippets =
    options.snippets ||
    (state.interventions
      ? state.interventions
          .filter((row) => row.orateur_id === speaker.id)
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 3)
      : []);

  const content = $("#speaker-content");
  if (!content) return;
  content.innerHTML = speakerDialogHTML(speaker, {
    snippets,
    link: options.link ?? true,
  });

  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => renderSpeakerTimeline(speaker));
}

function setupDialog() {
  const dialog = $("#speaker-dialog");
  if (!dialog || dialog.dataset.ready === "true") return;
  dialog.dataset.ready = "true";
  dialog
    .querySelector(".dialog-close")
    ?.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

function setupSpeakerClicks() {
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-speaker]");
    if (!trigger) return;
    const speaker = state.speakerById.get(trigger.dataset.speaker);
    if (speaker) openSpeaker(speaker);
  });
}

/* ------------------------------------------------------------------ */
/* Page récit                                                          */
/* ------------------------------------------------------------------ */

function renderKpis() {
  const element = $("#kpis");
  if (!element || !state.meta) return;
  const meta = state.meta;
  const taux = meta.n_interventions
    ? (100 * meta.n_avec_mention) / meta.n_interventions
    : 0;

  const cards = [
    {
      label: "Interventions",
      value: fmt.format(meta.n_interventions),
      note: "dans le corpus",
    },
    {
      label: "Avec mention",
      value: fmt.format(meta.n_avec_mention),
      note: `${pct(taux)} des interventions`,
    },
    {
      label: "Occurrences",
      value: fmt.format(meta.n_occurrences),
      note: "de la famille « républi* »",
    },
    {
      label: "Orateurs",
      value: fmt.format(meta.n_speakers_avec_mention),
      note: "avec au moins une mention",
    },
  ];

  element.innerHTML = cards
    .map(
      (card) => `
        <div class="kpi">
          <span class="kpi-label">${esc(card.label)}</span>
          <span class="kpi-value">${esc(card.value)}</span>
          <span class="kpi-note">${esc(card.note)}</span>
        </div>`,
    )
    .join("");
}

function renderTimeline(legislature = "all") {
  const element = $("#chart-timeline");
  if (!element || !state.chronologie) return;

  const data =
    legislature === "all"
      ? state.chronologie.global
      : state.chronologie.by_leg[legislature] || [];

  if (!data.length) {
    element.innerHTML = '<p class="small-note">Pas de données pour cette période.</p>';
    return;
  }

  const shapes = [];
  const annotations = [];

  if (legislature === "all" || legislature === "15" || legislature === "16") {
    shapes.push({
      type: "line",
      xref: "x",
      yref: "paper",
      x0: "2022-06-01",
      x1: "2022-06-01",
      y0: 0,
      y1: 1,
      line: { color: "#65615a", width: 1, dash: "dot" },
    });
    annotations.push({
      xref: "x",
      yref: "paper",
      x: "2022-06-01",
      y: 1.03,
      text: "15e → 16e",
      showarrow: false,
      font: { size: 10, color: "#65615a" },
    });
  }

  if (legislature === "all" || legislature === "16") {
    shapes.push({
      type: "line",
      xref: "x",
      yref: "paper",
      x0: "2024-06-01",
      x1: "2024-06-01",
      y0: 0,
      y1: 1,
      line: { color: "#8c1d1d", width: 1, dash: "dot" },
    });
    annotations.push({
      xref: "x",
      yref: "paper",
      x: "2024-06-01",
      y: 1.03,
      text: "fin du corpus",
      showarrow: false,
      font: { size: 10, color: "#8c1d1d" },
    });
  }

  const trace = {
    type: "bar",
    x: data.map((row) => `${row.mois}-01`),
    y: data.map((row) => row.n_avec),
    customdata: data.map((row) => [row.n, row.taux, row.mois]),
    marker: { color: "#8c1d1d", opacity: 0.82 },
    hovertemplate:
      "%{customdata[2]}<br>%{y} intervention(s) avec mention<br>" +
      "%{customdata[0]} intervention(s) au total<br>" +
      "Taux : %{customdata[1]:.2f} %<extra></extra>",
  };

  plot(element, [trace], {
    height: 420,
    margin: { l: 50, r: 20, t: 36, b: 40 },
    bargap: 0.16,
    xaxis: { type: "date", tickformat: "%Y", dtick: "M12", title: "" },
    yaxis: { title: "Interventions avec mention" },
    shapes,
    annotations,
  });
}

function renderGroupTable(rows) {
  const body = $("#table-groupes tbody");
  if (!body) return;
  const sorted = rows.slice().sort((a, b) => b.taux - a.taux);
  body.innerHTML = sorted
    .map(
      (row) => `
        <tr>
          <td>${esc(row.label_public)}</td>
          <td class="num">${fmt.format(row.n_interv)}</td>
          <td class="num">${fmt.format(row.n_avec)}</td>
          <td class="num">${fmt2.format(row.taux)} %<br><span class="rank-meta">[${fmt1.format(row.taux_ci_low)}–${fmt1.format(row.taux_ci_high)}]</span></td>
          <td class="num">${fmt1.format(row.diffusion)} %</td>
          <td class="num">${fmt2.format(row.gini)}</td>
        </tr>`,
    )
    .join("");
}

function renderGroupes() {
  const element = $("#chart-groupes");
  const legSelect = $("#groupes-leg");
  const smallCheck = $("#groupes-small");
  if (!element || !state.groupes) return;

  const legislature = legSelect?.value || "total";
  const showSmall = Boolean(smallCheck?.checked);

  let rows = state.groupes.filter(
    (row) =>
      String(row.legislature) === String(legislature) &&
      row.groupe !== "TOUS" &&
      row.groupe !== "Non renseigné",
  );

  if (!showSmall) {
    rows = rows.filter((row) => row.n_interv >= SMALL_GROUP_THRESHOLD);
  }

  if (!rows.length) {
    element.innerHTML = '<p class="small-note">Pas de groupe à afficher.</p>';
    renderGroupTable([]);
    renderBlocLegend("#legend-groupes", []);
    return;
  }

  rows.sort((a, b) => a.taux - b.taux);
  const overall = state.groupes.find(
    (row) =>
      row.groupe === "TOUS" &&
      String(row.legislature) === String(legislature),
  );
  const maxN = Math.max(...rows.map((row) => row.n_interv));
  const maxHigh = Math.max(...rows.map((row) => row.taux_ci_high));

  const trace = {
    type: "scatter",
    mode: "markers",
    x: rows.map((row) => row.taux),
    y: rows.map((row) => row.label_public),
    error_x: {
      type: "data",
      symmetric: false,
      array: rows.map((row) => row.taux_ci_high - row.taux),
      arrayminus: rows.map((row) => row.taux - row.taux_ci_low),
      color: "#8b8174",
      thickness: 1.2,
      width: 0,
    },
    marker: {
      size: rows.map(
        (row) => 9 + 20 * Math.sqrt(row.n_interv / maxN),
      ),
      color: rows.map((row) => BLOC_COLORS[row.bloc] || BLOC_COLORS.Autres),
      opacity: 0.86,
      line: { color: "#fffdf8", width: 1.2 },
    },
    customdata: rows.map((row) => [
      row.n_interv,
      row.n_avec,
      row.taux_ci_low,
      row.taux_ci_high,
      row.diffusion,
      row.gini,
    ]),
    hovertemplate:
      "<b>%{y}</b><br>" +
      "Taux : %{x:.2f} %<br>" +
      "IC 95 % : %{customdata[2]:.2f}–%{customdata[3]:.2f} %<br>" +
      "%{customdata[1]} / %{customdata[0]} interventions<br>" +
      "Diffusion : %{customdata[4]:.1f} %<br>" +
      "Gini : %{customdata[5]:.2f}<extra></extra>",
  };

  const shapes = [];
  const annotations = [];
  if (overall) {
    shapes.push({
      type: "line",
      xref: "x",
      yref: "paper",
      x0: overall.taux,
      x1: overall.taux,
      y0: 0,
      y1: 1,
      line: { color: "#1f1e1b", width: 1, dash: "dot" },
    });
    annotations.push({
      xref: "x",
      yref: "paper",
      x: overall.taux,
      y: 1.02,
      text: `Moyenne : ${pct(overall.taux)}`,
      showarrow: false,
      font: { size: 10, color: "#1f1e1b" },
    });
  }

  plot(element, [trace], {
    height: Math.max(380, rows.length * 40 + 90),
    margin: { l: 10, r: 30, t: 36, b: 46 },
    xaxis: {
      title: "Taux d’interventions avec mention (%)",
      range: [0, Math.max(3.5, maxHigh * 1.1)],
    },
    yaxis: {
      automargin: true,
      categoryorder: "array",
      categoryarray: rows.map((row) => row.label_public),
    },
    shapes,
    annotations,
  });

  renderGroupTable(rows);
  renderBlocLegend("#legend-groupes", rows);
}

function renderBlocLegend(selector, rows) {
  const element = $(selector);
  if (!element) return;
  const present = new Set(rows.map((row) => row.bloc).filter(Boolean));
  const ordered = BLOC_ORDER.filter((bloc) => present.has(bloc));
  if (!ordered.length) {
    element.innerHTML = "";
    return;
  }
  element.innerHTML =
    '<span class="legend-caption">Famille indicative :</span>' +
    ordered
      .map(
        (bloc) => `
        <span class="legend-item">
          <span class="legend-swatch" style="background:${BLOC_COLORS[bloc] || BLOC_COLORS.Autres}"></span>
          ${esc(bloc)}
        </span>`,
      )
      .join("");
}

function rankItem(speaker, extra = "") {
  return `
    <li>
      <span class="rank-name">${esc(speaker.nom)}</span>
      <span class="rank-meta">${esc(speaker.label_groupe)} · ${fmt.format(speaker.n_avec)} / ${fmt.format(speaker.n_interv)} interventions · ${pct(speaker.taux)}${extra}</span>
      <button type="button" data-speaker="${esc(speaker.id)}">Fiche</button>
    </li>`;
}

function renderOrateurs() {
  const element = $("#chart-orateurs");
  const catSelect = $("#orateurs-cat");
  const seuilSelect = $("#orateurs-seuil");
  if (!element || !state.orateurs) return;

  const categorie = catSelect?.value || "all";
  const seuil = Number(seuilSelect?.value || 50);

  const pool = state.orateurs.filter(
    (speaker) =>
      speaker.n_avec > 0 &&
      (categorie === "all" || speaker.categorie === categorie),
  );
  const poolSeuil = pool.filter((speaker) => speaker.n_interv >= seuil);

  if (!poolSeuil.length) {
    element.innerHTML =
      '<p class="small-note">Aucun orateur ne passe ce seuil pour cette catégorie.</p>';
  } else {
    const maxOcc = Math.max(...poolSeuil.map((speaker) => speaker.n_occ));
    const overall = state.meta
      ? (100 * state.meta.n_avec_mention) / state.meta.n_interventions
      : 0;

    const trace = {
      type: "scatter",
      mode: "markers",
      x: poolSeuil.map((speaker) => speaker.n_interv),
      y: poolSeuil.map((speaker) => speaker.taux),
      customdata: poolSeuil.map((speaker) => [
        speaker.id,
        speaker.nom,
        speaker.label_groupe,
        speaker.n_interv,
        speaker.n_avec,
        speaker.taux_ci_low,
        speaker.taux_ci_high,
        speaker.n_occ,
        speaker.categorie,
      ]),
      marker: {
        size: poolSeuil.map(
          (speaker) => 6 + 24 * Math.sqrt(speaker.n_occ / maxOcc),
        ),
        color: poolSeuil.map(
          (speaker) => BLOC_COLORS[speaker.bloc] || BLOC_COLORS.Autres,
        ),
        opacity: 0.72,
        line: { color: "#fffdf8", width: 0.8 },
      },
      hovertemplate:
        "<b>%{customdata[1]}</b><br>" +
        "%{customdata[2]} · %{customdata[8]}<br>" +
        "%{customdata[4]} / %{customdata[3]} interventions avec mention<br>" +
        "Taux : %{y:.2f} % (IC 95 % : %{customdata[5]:.2f}–%{customdata[6]:.2f} %)<br>" +
        "%{customdata[7]} occurrence(s)<extra></extra>",
    };

    plot(element, [trace], {
      height: 540,
      margin: { l: 54, r: 24, t: 30, b: 50 },
      xaxis: {
        type: "log",
        title: "Interventions de l’orateur (échelle log)",
      },
      yaxis: { title: "Taux de mentions (%)", rangemode: "tozero" },
      shapes: [
        {
          type: "line",
          xref: "paper",
          yref: "y",
          x0: 0,
          x1: 1,
          y0: overall,
          y1: overall,
          line: { color: "#1f1e1b", width: 1, dash: "dot" },
        },
      ],
      annotations: [
        {
          xref: "paper",
          yref: "y",
          x: 1,
          y: overall,
          text: `Moyenne : ${pct(overall)}`,
          showarrow: false,
          xanchor: "right",
          yshift: 10,
          font: { size: 10, color: "#1f1e1b" },
        },
      ],
    });

    if (typeof element.on === "function" && element.dataset.clickReady !== "true") {
      element.dataset.clickReady = "true";
      element.on("plotly_click", (event) => {
        const id = event.points?.[0]?.customdata?.[0];
        const speaker = state.speakerById.get(id);
        if (speaker) openSpeaker(speaker);
      });
    }
  }

  const topVolume = pool
    .slice()
    .sort((a, b) => b.n_avec - a.n_avec || b.n_occ - a.n_occ)
    .slice(0, 10);
  const topTaux = poolSeuil
    .slice()
    .sort((a, b) => b.taux - a.taux || b.n_avec - a.n_avec)
    .slice(0, 10);

  const volumeList = $("#top-volume");
  const tauxList = $("#top-taux");
  if (volumeList) volumeList.innerHTML = topVolume.map((s) => rankItem(s)).join("");
  if (tauxList) tauxList.innerHTML = topTaux.map((s) => rankItem(s)).join("");

  const note = $("#top-taux-note");
  if (note) {
    note.textContent = `Au moins ${seuil} interventions. IC 95 % dans les fiches.`;
  }

  renderBlocLegend("#legend-orateurs", poolSeuil);
}

function renderThemes() {
  const barElement = $("#chart-themes");
  const heatElement = $("#chart-heatmap");
  if (!barElement || !state.themes) return;

  const includeOutliers = Boolean($("#themes-outliers")?.checked);
  const rows = state.themes.niveau1
    .filter((theme) => includeOutliers || theme.id !== "-1_Outliers")
    .slice()
    .sort((a, b) => b.n - a.n);

  const barTrace = {
    type: "bar",
    orientation: "h",
    x: rows.map((theme) => theme.n),
    y: rows.map((theme) => theme.label_public),
    customdata: rows.map((theme) => [
      theme.part,
      theme.by_leg?.["15"] || 0,
      theme.by_leg?.["16"] || 0,
      theme.label_research,
    ]),
    marker: {
      color: rows.map((theme) =>
        theme.id === "-1_Outliers" ? "#b7ad9e" : "#8c1d1d",
      ),
      opacity: 0.85,
    },
    hovertemplate:
      "<b>%{y}</b><br>" +
      "%{x} mention(s) · %{customdata[0]:.1f} % du total<br>" +
      "15e : %{customdata[1]} · 16e : %{customdata[2]}<br>" +
      "<em>%{customdata[3]}</em><extra></extra>",
  };

  plot(barElement, [barTrace], {
    height: Math.max(380, rows.length * 34 + 80),
    margin: { l: 10, r: 24, t: 20, b: 40 },
    xaxis: { title: "Nombre de mentions" },
    yaxis: {
      automargin: true,
      categoryorder: "array",
      categoryarray: rows.map((theme) => theme.label_public),
    },
  });

  if (!heatElement || !state.themes.heatmap) return;

  const allThemes = state.themes.heatmap.themes;
  const keepIndexes = allThemes
    .map((id, index) => ({ id, index }))
    .filter(({ id }) => includeOutliers || id !== "-1_Outliers");

  const groups = state.themes.heatmap.groupes;
  const raw = groups.map((_, groupIndex) =>
    keepIndexes.map(
      ({ index }) => state.themes.heatmap.values[groupIndex]?.[index] || 0,
    ),
  );
  const normalised = raw.map((row) => {
    const sum = row.reduce((total, value) => total + value, 0);
    return row.map((value) => (sum ? (100 * value) / sum : 0));
  });

  const y = groups.map((group) => groupLabel(group));
  const x = keepIndexes.map(({ id }) => themeLabel(id));

  // Plotly affiche la première ligne en bas : on inverse pour garder
  // l'ordre de lecture de haut en bas.
  const z = normalised.slice().reverse();
  const customdata = raw.slice().reverse();
  const yReversed = y.slice().reverse();

  plot(heatElement, [
    {
      type: "heatmap",
      z,
      x,
      y: yReversed,
      customdata,
      colorscale: [
        [0, "#fffdf8"],
        [0.2, "#f1e2df"],
        [0.5, "#c98a86"],
        [1, "#8c1d1d"],
      ],
      colorbar: { title: "% du groupe", thickness: 12, len: 0.7 },
      hovertemplate:
        "<b>%{y}</b><br>%{x}<br>" +
        "%{z:.1f} % des mentions du groupe<br>" +
        "(%{customdata} mention(s))<extra></extra>",
    },
  ], {
    height: 560,
    margin: { l: 10, r: 30, t: 20, b: 120 },
    xaxis: { tickangle: -35, automargin: true },
    yaxis: { automargin: true },
  });
}

async function initIndex() {
  const [meta, chronologie, groupes, orateurs, themes, labels] =
    await Promise.all([
      loadJSON("data/meta.json"),
      loadJSON("data/chronologie.json"),
      loadJSON("data/groupes.json"),
      loadJSON("data/orateurs.json"),
      loadJSON("data/themes.json"),
      loadJSON("data/labels.json"),
    ]);

  state.meta = meta;
  state.chronologie = chronologie;
  state.groupes = groupes;
  state.orateurs = orateurs;
  state.themes = themes;
  state.labels = labels;
  state.speakerById = new Map(orateurs.map((speaker) => [speaker.id, speaker]));

  initFooter(meta);
  renderKpis();
  renderTimeline("all");
  renderGroupes();
  renderOrateurs();
  renderThemes();
  setupDialog();
  setupSpeakerClicks();

  $("#timeline-leg")?.addEventListener("change", (event) => {
    renderTimeline(event.target.value);
  });
  $("#groupes-leg")?.addEventListener("change", renderGroupes);
  $("#groupes-small")?.addEventListener("change", renderGroupes);
  $("#orateurs-cat")?.addEventListener("change", renderOrateurs);
  $("#orateurs-seuil")?.addEventListener("change", renderOrateurs);
  $("#themes-outliers")?.addEventListener("change", renderThemes);
}

/* ------------------------------------------------------------------ */
/* Page explorateur                                                    */
/* ------------------------------------------------------------------ */

function populateExplorerFilters() {
  const groups = Array.from(
    new Set(state.interventions.map((row) => row.groupe).filter(Boolean)),
  ).sort((a, b) => groupLabel(a).localeCompare(groupLabel(b), "fr"));

  const themeCounts = new Map();
  state.interventions.forEach((row) => {
    themeCounts.set(row.theme, (themeCounts.get(row.theme) || 0) + 1);
  });
  const themes = Array.from(themeCounts.keys()).sort(
    (a, b) => (themeCounts.get(b) || 0) - (themeCounts.get(a) || 0),
  );

  const speakers = state.orateurs
    .filter((speaker) => speaker.n_avec > 0)
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

  const groupSelect = $("#f-groupe");
  if (groupSelect) {
    groupSelect.insertAdjacentHTML(
      "beforeend",
      groups
        .map(
          (group) =>
            `<option value="${esc(group)}">${esc(groupLabel(group))}</option>`,
        )
        .join(""),
    );
  }

  const themeSelect = $("#f-theme");
  if (themeSelect) {
    themeSelect.insertAdjacentHTML(
      "beforeend",
      themes
        .map(
          (theme) =>
            `<option value="${esc(theme)}">${esc(themeLabel(theme))}</option>`,
        )
        .join(""),
    );
  }

  const speakerSelect = $("#f-orateur");
  if (speakerSelect) {
    speakerSelect.insertAdjacentHTML(
      "beforeend",
      speakers
        .map(
          (speaker) =>
            `<option value="${esc(speaker.id)}">${esc(speaker.nom)} — ${esc(speaker.label_groupe)}</option>`,
        )
        .join(""),
    );
  }
}

function getFilters() {
  return {
    q: $("#f-search")?.value.trim() || "",
    leg: $("#f-leg")?.value || "all",
    groupe: $("#f-groupe")?.value || "all",
    theme: $("#f-theme")?.value || "all",
    orateur: $("#f-orateur")?.value || "all",
    occ: Number($("#f-occ")?.value || 0),
  };
}

function filterInterventions() {
  const filters = getFilters();
  const query = norm(filters.q);

  return state.interventions.filter((row) => {
    if (filters.leg !== "all" && String(row.legislature) !== filters.leg) {
      return false;
    }
    if (filters.groupe !== "all" && row.groupe !== filters.groupe) return false;
    if (filters.theme !== "all" && row.theme !== filters.theme) return false;
    if (filters.orateur !== "all" && row.orateur_id !== filters.orateur) {
      return false;
    }
    if (filters.occ && row.n_occ < filters.occ) return false;
    if (query) {
      const haystack = norm(
        `${row.orateur} ${row.groupe} ${groupLabel(row.groupe)} ${row.theme} ${row.theme_public} ${row.theme_research} ${row.snippet} ${row.point}`,
      );
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function syncExplorerURL() {
  const filters = getFilters();
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.leg !== "all") params.set("leg", filters.leg);
  if (filters.groupe !== "all") params.set("groupe", filters.groupe);
  if (filters.theme !== "all") params.set("theme", filters.theme);
  if (filters.orateur !== "all") params.set("orateur_id", filters.orateur);
  if (filters.occ) params.set("occ", String(filters.occ));
  const suffix = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${suffix ? `?${suffix}` : ""}`,
  );
}

function renderExplorerTable() {
  const body = $("#table-interventions tbody");
  if (!body) return;

  const total = state.filtered.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.page >= pages) state.page = pages - 1;
  if (state.page < 0) state.page = 0;

  const start = state.page * PAGE_SIZE;
  const rows = state.filtered.slice(start, start + PAGE_SIZE);

  if (!rows.length) {
    body.innerHTML =
      '<tr><td colspan="6" class="loading-cell">Aucune intervention ne correspond à ces filtres.</td></tr>';
  } else {
    body.innerHTML = rows
      .map(
        (row) => `
          <tr>
            <td>${formatDate(row.date)}</td>
            <td>${
              state.speakerById.has(row.orateur_id)
                ? `<button type="button" class="speaker-link" data-speaker="${esc(row.orateur_id)}">${esc(row.orateur)}</button>`
                : esc(row.orateur)
            }</td>
            <td>${esc(groupLabel(row.groupe))}</td>
            <td>${esc(row.theme_public)}</td>
            <td class="num">${row.n_occ}</td>
            <td>${esc(row.snippet)}</td>
          </tr>`,
      )
      .join("");
  }

  const count = $("#result-count");
  if (count) {
    count.textContent = `${fmt.format(total)} intervention${total > 1 ? "s" : ""} sur ${fmt.format(state.interventions.length)}`;
  }

  const info = $("#page-info");
  if (info) info.textContent = `Page ${state.page + 1} / ${pages}`;

  const prev = $("#page-prev");
  const next = $("#page-next");
  if (prev) prev.disabled = state.page <= 0;
  if (next) next.disabled = state.page >= pages - 1;
}

function applyExplorerFilters({ sync = true } = {}) {
  state.filtered = filterInterventions();
  state.page = 0;
  renderExplorerTable();
  if (sync) syncExplorerURL();
}

function readExplorerQuery() {
  const params = new URLSearchParams(window.location.search);
  const setValue = (id, value) => {
    const element = $(id);
    if (!element || !value) return;
    if (element.tagName === "SELECT") {
      const option = Array.from(element.options).find(
        (candidate) => candidate.value === value,
      );
      if (option) element.value = value;
    } else {
      element.value = value;
    }
  };
  setValue("#f-search", params.get("q"));
  setValue("#f-leg", params.get("leg"));
  setValue("#f-groupe", params.get("groupe"));
  setValue("#f-theme", params.get("theme"));
  setValue("#f-orateur", params.get("orateur_id"));
  setValue("#f-occ", params.get("occ"));
}

function csvCell(value) {
  const text = String(value ?? "");
  if (/[;"\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function downloadFiltered(kind) {
  if (!state.filtered.length) {
    window.alert("Aucune ligne à télécharger avec les filtres actuels.");
    return;
  }

  const rows = state.filtered;
  const stamp = new Date().toISOString().slice(0, 10);
  let blob;
  let filename;

  if (kind === "jsonl") {
    const content = rows
      .map((row) => JSON.stringify(row))
      .join("\n");
    blob = new Blob([`${content}\n`], {
      type: "application/x-ndjson;charset=utf-8",
    });
    filename = `republique-interventions-${stamp}.jsonl`;
  } else {
    const header = [
      "date",
      "orateur",
      "groupe",
      "theme",
      "occurrences",
      "extrait",
      "point",
    ];
    const lines = [
      header.join(";"),
      ...rows.map((row) =>
        [
          row.date,
          row.orateur,
          groupLabel(row.groupe),
          row.theme_public,
          row.n_occ,
          row.snippet,
          row.point,
        ]
          .map(csvCell)
          .join(";"),
      ),
    ];
    blob = new Blob([`\uFEFF${lines.join("\r\n")}\r\n`], {
      type: "text/csv;charset=utf-8",
    });
    filename = `republique-interventions-${stamp}.csv`;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function initExplorer() {
  const [meta, orateurs, labels, themes, interventions] = await Promise.all([
    loadJSON("data/meta.json"),
    loadJSON("data/orateurs.json"),
    loadJSON("data/labels.json"),
    loadJSON("data/themes.json"),
    loadJSONL("data/interventions.jsonl"),
  ]);

  state.meta = meta;
  state.orateurs = orateurs;
  state.labels = labels;
  state.themes = themes;
  state.interventions = interventions;
  state.speakerById = new Map(orateurs.map((speaker) => [speaker.id, speaker]));

  initFooter(meta);
  setupDialog();
  setupSpeakerClicks();
  populateExplorerFilters();
  readExplorerQuery();
  applyExplorerFilters({ sync: false });

  const form = $("#filters");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    applyExplorerFilters();
  });

  $("#f-apply")?.addEventListener("click", () => applyExplorerFilters());
  $("#f-reset")?.addEventListener("click", () => {
    form?.reset();
    $("#f-occ").value = "";
    window.history.replaceState(null, "", window.location.pathname);
    applyExplorerFilters({ sync: false });
  });

  ["#f-leg", "#f-groupe", "#f-theme", "#f-orateur"].forEach((selector) => {
    $(selector)?.addEventListener("change", () => applyExplorerFilters());
  });

  let searchTimer = null;
  $("#f-search")?.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => applyExplorerFilters(), 250);
  });

  $("#page-prev")?.addEventListener("click", () => {
    state.page = Math.max(0, state.page - 1);
    renderExplorerTable();
  });
  $("#page-next")?.addEventListener("click", () => {
    const pages = Math.max(1, Math.ceil(state.filtered.length / PAGE_SIZE));
    state.page = Math.min(pages - 1, state.page + 1);
    renderExplorerTable();
  });

  $("#download-csv")?.addEventListener("click", () => downloadFiltered("csv"));
  $("#download-jsonl")?.addEventListener("click", () =>
    downloadFiltered("jsonl"),
  );
}

/* ------------------------------------------------------------------ */
/* Page méthode                                                        */
/* ------------------------------------------------------------------ */

async function initMethode() {
  const [meta, labels, themes] = await Promise.all([
    loadJSON("data/meta.json"),
    loadJSON("data/labels.json"),
    loadJSON("data/themes.json"),
  ]);

  state.meta = meta;
  state.labels = labels;
  state.themes = themes;

  initFooter(meta);

  const groupBody = $("#table-groupes-methode tbody");
  if (groupBody) {
    groupBody.innerHTML = Object.entries(labels.groupes)
      .sort((a, b) => a[1].public.localeCompare(b[1].public, "fr"))
      .map(
        ([raw, value]) => `
          <tr>
            <td>${esc(value.public)}</td>
            <td><code>${esc(raw)}</code></td>
            <td>${esc(value.bloc)}</td>
          </tr>`,
      )
      .join("");
  }

  const themeBody = $("#table-themes-methode tbody");
  if (themeBody) {
    themeBody.innerHTML = themes.niveau1
      .slice()
      .sort((a, b) => b.n - a.n)
      .map(
        (theme) => `
          <tr>
            <td>${esc(theme.label_public)}</td>
            <td><code>${esc(theme.label_research)}</code></td>
            <td class="num">${fmt.format(theme.n)}</td>
          </tr>`,
      )
      .join("");
  }

  const outliers = $("#outliers-count");
  if (outliers) outliers.textContent = fmt.format(meta.n_outliers);

  const snapshot = $("#snapshot");
  if (snapshot) {
    const rows = [
      ["Version", meta.version],
      ["Snapshot généré le", formatLongDate(meta.generated_at)],
      ["Commit source", meta.source_commit],
      ["État du dépôt", meta.source_dirty ? "modifications locales" : "propre"],
      ["Période", `${meta.date_min} → ${meta.date_max}`],
      ["Interventions", fmt.format(meta.n_interventions)],
      ["Avec mention", fmt.format(meta.n_avec_mention)],
      ["Occurrences", fmt.format(meta.n_occurrences)],
      ["Orateurs", fmt.format(meta.n_speakers)],
      ["Orateurs avec mention", fmt.format(meta.n_speakers_avec_mention)],
      ["Mentions non classées", fmt.format(meta.n_outliers)],
    ];
    snapshot.innerHTML = `
      <dl>
        ${rows
          .map(
            ([label, value]) =>
              `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`,
          )
          .join("")}
      </dl>`;
  }
}

/* ------------------------------------------------------------------ */
/* Démarrage                                                           */
/* ------------------------------------------------------------------ */

document.addEventListener("DOMContentLoaded", async () => {
  initThemeToggle();
  const page = document.body.dataset.page;
  try {
    if (page === "index") await initIndex();
    else if (page === "explorer") await initExplorer();
    else if (page === "methode") await initMethode();
  } catch (error) {
    showError(error);
  }
});
