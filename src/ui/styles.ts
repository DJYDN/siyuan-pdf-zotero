export const CSS = `
.pz-reader, .pz-dock { color: var(--b3-theme-on-background); font-size: 14px; }
.pz-reader { position: relative; height: 100%; display: flex; flex-direction: column; background: var(--b3-theme-background); transition:box-shadow .16s ease; container-type:inline-size; }
.pz-reader.is-workspace-active { box-shadow:inset 3px 0 0 var(--b3-theme-primary); }
.pz-toolbar { display: flex; align-items: center; flex-wrap: nowrap; overflow:hidden; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--b3-border-color); flex: 0 0 auto; min-height: 40px; position: relative; z-index: 7; background: var(--b3-theme-background); }
.pz-toolbar .pz-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 80px; }
.pz-reader-active-dot { display:none; width:7px; height:7px; border-radius:50%; background:var(--b3-theme-primary); flex:0 0 auto; }
.pz-compact-meta { display:none; flex:0 0 auto; font-size:11px; color:var(--b3-theme-on-surface-variant); white-space:nowrap; }
.pz-reader.is-workspace-inactive .pz-topbar { min-height:28px; padding:3px 8px; gap:5px; cursor:pointer; }
.pz-reader.is-workspace-inactive .pz-topbar:not(.pz-shared-toolbar) > :not(.pz-reader-active-dot):not(.pz-title):not(.pz-compact-meta) { display:none !important; }
.pz-reader.is-workspace-inactive .pz-compact-meta { display:inline; }
.pz-reader.is-workspace-active .pz-reader-active-dot { display:inline-block; }
/* Non-host reader: a stable one-line tab caption; the full color toolbar stays on the host. */
.pz-reader .pz-topbar.pz-compact-toolbar { min-height:28px !important; max-height:28px !important; padding:3px 8px !important; gap:5px !important; cursor:pointer; }
.pz-reader .pz-topbar.pz-compact-toolbar > :not(.pz-reader-active-dot):not(.pz-title):not(.pz-compact-meta) { display:none !important; }
.pz-reader .pz-topbar.pz-compact-toolbar > .pz-title { display:block !important; }
.pz-reader .pz-topbar.pz-compact-toolbar > .pz-compact-meta { display:inline !important; }
.pz-reader.is-workspace-inactive .pz-topbar.pz-shared-toolbar { min-height:40px; padding:6px 10px; gap:6px; cursor:default; }
.pz-reader.is-workspace-inactive .pz-topbar.pz-shared-toolbar > * { display:inline-flex !important; }
.pz-reader.is-workspace-inactive .pz-topbar.pz-shared-toolbar > .pz-title { display:block !important; }
.pz-reader.is-workspace-inactive .pz-topbar.pz-shared-toolbar > .pz-sep { display:block !important; }
.pz-reader.is-workspace-inactive .pz-topbar.pz-shared-toolbar > .pz-compact-meta { display:none !important; }
.pz-topbar.pz-shared-toolbar { border-bottom-color:var(--b3-theme-primary); box-shadow:0 1px 0 color-mix(in srgb,var(--b3-theme-primary) 35%,transparent); }
.pz-topbar.pz-shared-toolbar .pz-title::before { content:"当前 PDF · "; color:var(--b3-theme-primary); font-weight:500; }
.pz-topbar:not(.pz-host-caption) { display:flex !important; visibility:visible !important; opacity:1 !important; transform:none !important; pointer-events:auto !important; flex:0 0 40px; min-height:40px; max-height:40px; position:relative !important; top:0; }
.pz-topbar.pz-shared-toolbar { display:flex !important; visibility:visible !important; opacity:1 !important; pointer-events:auto !important; flex:0 0 40px !important; min-height:40px !important; max-height:40px !important; overflow:hidden; }
.pz-topbar.pz-host-caption { display:none !important; }
.pz-topbar.pz-host-caption > :not(.pz-reader-active-dot):not(.pz-title):not(.pz-compact-meta) { display:none !important; }
.pz-topbar.pz-host-caption > .pz-title { display:block !important; }
.pz-topbar.pz-host-caption > .pz-compact-meta { display:inline !important; }
.pz-toolbar button, .pz-bottombar button, .pz-dock button, .pz-float button { border: 1px solid var(--b3-border-color); background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); border-radius: 6px; padding: 3px 8px; cursor: pointer; font-size: 13px; }
.pz-toolbar button:hover, .pz-bottombar button:hover, .pz-dock button:hover, .pz-float button:hover { background: var(--b3-theme-surface-lighter); }
.pz-toolbar button:disabled, .pz-bottombar button:disabled { opacity: .45; cursor: default; }
.pz-page-input { width: 48px; text-align: center; border: 1px solid var(--b3-border-color); background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); border-radius: 6px; padding: 2px 4px; }
.pz-sep { width: 1px; height: 18px; background: var(--b3-border-color); margin: 0 2px; }
/* Isolation keeps every reader overlay (QA panel, side panel, float bars) inside the reader's own
   stacking context. Without it a child with z-index 1000 competed at the root context — every
   ancestor between the body pane and <body> is positioned but has z-index auto, which creates no
   context — so the Q&A panel could paint above unrelated SiYuan UI such as the bazaar or other
   tabs. */
.pz-body { flex: 1; min-height: 0; display: flex; position: relative; overflow: hidden; isolation: isolate; }
.pz-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; position:relative; }
.pz-pages { flex: 1; min-width: 0; min-height: 0; overflow: auto; background: #4b4f56; padding: 18px 12px; scroll-behavior: auto; overflow-anchor: none; }
.pz-bottombar { display:flex; align-items:center; flex-wrap:nowrap; white-space:nowrap; gap:6px; padding:5px 8px; border:1px solid var(--b3-border-color); border-radius:8px; background:color-mix(in srgb,var(--b3-theme-background) 94%,transparent); box-shadow:0 3px 14px rgba(0,0,0,.20); position:absolute; z-index:7; left:50%; bottom:9px; max-width:calc(100% - 20px); overflow:hidden; transform:translate(-50%,8px); opacity:0; pointer-events:none; transition:opacity .16s ease,transform .16s ease; }
.pz-reader.is-workspace-active .pz-main:hover .pz-bottombar,
.pz-reader.is-workspace-active .pz-bottombar:focus-within { opacity:1; transform:translate(-50%,0); pointer-events:auto; }
.pz-reader.is-workspace-inactive .pz-bottombar { display:none; }
.pz-view-mode { display:inline-flex; align-items:center; gap:4px; max-width:92px; }
.pz-view-mode [data-role="view-mode-label"] { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
/* Overlay drawer: opening outline/panel must never resize or reflow PDF pages. */
.pz-side { display: none; position: absolute; inset: 0 auto 0 0; z-index: 30; width: min(340px, 82%); overflow: auto; background: var(--b3-theme-surface); padding: 10px; border-right: 1px solid var(--b3-border-color); box-shadow: 8px 0 24px rgba(0,0,0,.28); }
.pz-side.is-open { display: block; }
.pz-side-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; font-size: 12px; color: var(--b3-theme-on-surface-variant); }
.pz-side-close { border: 1px solid var(--b3-border-color); background: var(--b3-theme-background); color: var(--b3-theme-on-surface); border-radius: 5px; width: 22px; height: 22px; cursor: pointer; line-height: 1; }
img[data-src*="#pz="], img[src*="#pz="] { cursor: pointer; outline: 0 !important; border: 0 !important; box-shadow: none !important; }
.pz-return-target { animation: pz-target-pulse 1s ease-in-out 2; }
@keyframes pz-target-pulse { 50% { opacity: .35; } }
.pz-shot-caption { margin-left: 6px; font-size: 12px; color: var(--b3-theme-on-surface); }
/* PDF++-style backlink callout: pastel title band, white excerpt body, no full tint. */
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] {
  --pz-callout-rgb: 255, 208, 0;
  --pz-callout-title-color: #6f81ef;
  --pz-callout-band-alpha: .28;
  --pz-callout-body-bg: color-mix(in srgb, var(--b3-theme-background) 94%, rgb(var(--pz-callout-rgb)) 6%);
  margin: 12px 0; padding: 0 !important; overflow: hidden;
  border: 1px solid rgba(var(--pz-callout-rgb), .55); border-radius: 8px;
  background: var(--pz-callout-body-bg) !important; background-image: none !important;
  color: var(--b3-theme-on-background) !important;
  -webkit-text-fill-color: var(--b3-theme-on-background) !important;
  box-shadow: 0 1px 3px rgba(0,0,0,.07);
}
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"][custom-pz-color="red"] { --pz-callout-rgb: 234, 82, 82; --pz-callout-band-alpha: .42; }
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"][custom-pz-color="blue"] { --pz-callout-rgb: 8, 109, 221; --pz-callout-band-alpha: .26; }
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"][custom-pz-color="purple"] { --pz-callout-rgb: 187, 97, 229; --pz-callout-band-alpha: .40; }
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"][custom-pz-color="none"] { --pz-callout-rgb: 130, 130, 130; --pz-callout-band-alpha: .18; }
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"]::before,
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"]::after {
  content: none !important; background: transparent !important; background-image: none !important;
}
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > div { padding: 0 !important; }
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > .p,
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > div > .p {
  margin: 0 !important; padding: 10px 14px !important; min-height: 20px;
  border: 0 !important; background: var(--pz-callout-body-bg) !important; background-image: none !important;
  color: var(--b3-theme-on-background) !important; -webkit-text-fill-color: var(--b3-theme-on-background) !important;
}
/* Title band: the first paragraph contains a linked "🔗 p.N" label. */
.protyle-wysiwyg .bq[custom-pz-callout="true"] > .p:first-of-type,
.protyle-wysiwyg .bq[custom-pz-callout="true"] > div > .p:first-child {
  padding: 7px 14px !important;
  color: var(--pz-callout-title-color) !important;
  -webkit-text-fill-color: var(--pz-callout-title-color) !important;
  background: rgba(var(--pz-callout-rgb), var(--pz-callout-band-alpha)) !important;
  background-image: none !important;
  border-bottom: 1px solid rgba(var(--pz-callout-rgb), .42) !important;
  border-radius: 8px 8px 0 0;
  font-size: .92em; font-weight: 400;
}
/* The chain glyph is outside the link and stays white like PDF++. */
.protyle-wysiwyg .bq[custom-pz-callout="true"] > .p:first-of-type::before,
.protyle-wysiwyg .bq[custom-pz-callout="true"] > div > .p:first-child::before {
  content: "🔗 "; color: #fff !important; -webkit-text-fill-color: #fff !important; font-weight: 400;
}
/* Body: keep the excerpt on a clean background, not a tinted card. */
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > .p:not(:first-of-type),
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > div > .p:not(:first-child),
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] :is(.callout__content,.callout-content),
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] :is(.callout__content,.callout-content) > .p {
  background: var(--pz-callout-body-bg) !important; background-image: none !important;
  color: var(--b3-theme-on-background) !important; -webkit-text-fill-color: var(--b3-theme-on-background) !important;
}
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > .p:not(:first-of-type) *,
.protyle-wysiwyg :is(.bq,[data-type="NodeCallout"])[custom-pz-callout="true"] > div > .p:not(:first-child) *,
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] :is(.callout__content,.callout-content) * {
  color: inherit !important; -webkit-text-fill-color: inherit !important;
}
.protyle-wysiwyg .bq[custom-pz-callout="true"] > .p:first-of-type :is(a,[data-type="a"]),
.protyle-wysiwyg .bq[custom-pz-callout="true"] > div > .p:first-child :is(a,[data-type="a"]) {
  color: var(--pz-callout-title-color) !important;
  -webkit-text-fill-color: var(--pz-callout-title-color) !important;
  text-decoration: underline; text-underline-offset: 2px;
}
/* Native SiYuan NodeCallout (created by > [!PDF|color]): title band + white body. */
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] > .callout-info {
  padding: 0 !important; margin: 0 !important;
  background: rgba(var(--pz-callout-rgb), var(--pz-callout-band-alpha)) !important;
  background-image: none !important;
  border-bottom: 1px solid rgba(var(--pz-callout-rgb), .42) !important;
  border-radius: 8px 8px 0 0;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] .callout-icon {
  display: none !important;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] .callout-title::before {
  content: "🔗 "; font-weight: 400;
  color: #fff !important; -webkit-text-fill-color: #fff !important;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] .callout-title {
  display: block; padding: 7px 14px !important; margin: 0 !important;
  color: var(--pz-callout-title-color) !important;
  -webkit-text-fill-color: var(--pz-callout-title-color) !important;
  font-size: .92em; font-weight: 400; line-height: 1.35;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] .callout-title :is(a,[data-type="a"]) {
  color: var(--pz-callout-title-color) !important;
  -webkit-text-fill-color: var(--pz-callout-title-color) !important;
  text-decoration: underline; text-underline-offset: 2px;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] > .callout-content {
  padding: 0 !important; margin: 0 !important;
  background: var(--pz-callout-body-bg) !important; background-image: none !important;
  color: var(--b3-theme-on-background) !important;
  -webkit-text-fill-color: var(--b3-theme-on-background) !important;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] > .callout-content > .p {
  margin: 0 !important; padding: 10px 14px !important; border: 0 !important;
  background: var(--pz-callout-body-bg) !important;
  color: var(--b3-theme-on-background) !important;
  -webkit-text-fill-color: var(--b3-theme-on-background) !important;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] > .callout-content * {
  color: inherit !important; -webkit-text-fill-color: inherit !important;
}
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] > .callout-content .p,
.protyle-wysiwyg [data-type="NodeCallout"][custom-pz-callout="true"] > .callout-content .p > div {
  font-weight: 400 !important; font-style: normal !important; font-family: inherit !important;
}
/* Index table column visibility toggled by the in-document filter bar. */
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols] { table-layout: auto !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="1"] col:nth-child(1),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="1"] th:nth-child(1),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="1"] td:nth-child(1) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="2"] col:nth-child(2),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="2"] th:nth-child(2),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="2"] td:nth-child(2) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="3"] col:nth-child(3),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="3"] th:nth-child(3),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="3"] td:nth-child(3) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="4"] col:nth-child(4),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="4"] th:nth-child(4),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="4"] td:nth-child(4) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="5"] col:nth-child(5),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="5"] th:nth-child(5),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="5"] td:nth-child(5) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="6"] col:nth-child(6),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="6"] th:nth-child(6),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="6"] td:nth-child(6) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="7"] col:nth-child(7),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="7"] th:nth-child(7),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="7"] td:nth-child(7) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="8"] col:nth-child(8),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="8"] th:nth-child(8),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="8"] td:nth-child(8) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="9"] col:nth-child(9),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="9"] th:nth-child(9),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="9"] td:nth-child(9) { display: none !important; }
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="10"] col:nth-child(10),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="10"] th:nth-child(10),
.protyle-wysiwyg [data-type="NodeTable"][custom-ai-hidden-cols~="10"] td:nth-child(10) { display: none !important; }
.pz-page { position: relative; margin: 0 auto 18px; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.35); overflow: hidden; }
.pz-canvas { position: absolute; inset: 0; display: block; }
.pz-text-layer { position: absolute; inset: 0; overflow: hidden; line-height: 1; text-align: initial; text-size-adjust: none; forced-color-adjust: none; transform-origin: 0 0; z-index: 2; }
.pz-text-layer :is(span, br) { color: transparent; position: absolute; white-space: pre; cursor: text; transform-origin: 0% 0%; user-select: text; }
.pz-text-layer .markedContent { display: contents; }
.pz-text-layer ::selection { background: transparent; color: transparent; }
/* Custom highlight layer. The container carries the opacity so overlapping line boxes composite as
   one group — per-rect alpha used to stack and paint dark blotches over formula superscripts. */
.pz-live-selection { position: fixed; inset: 0; z-index: 5000; pointer-events: none; opacity: .3; }
.pz-live-selection-rect { position: absolute; border-radius: 2px; background: #0064ff; }
.pz-overlay { position: absolute; inset: 0; z-index: 3; pointer-events: none; }
.pz-highlight { position: absolute; border-radius: 2px; mix-blend-mode: multiply; pointer-events: auto; cursor: context-menu; }
.pz-page-label { position: absolute; right: 6px; bottom: 4px; z-index: 4; font-size: 11px; color: rgba(0,0,0,.45); background: rgba(255,255,255,.65); padding: 0 4px; border-radius: 3px; pointer-events: none; }
.pz-side h3 { margin: 4px 0 10px; font-size: 14px; }
.pz-side .pz-empty { color: var(--b3-theme-on-surface-variant); font-size: 12px; line-height: 1.6; }
.pz-ann-card { border: 1px solid var(--b3-border-color); border-radius: 8px; padding: 8px; margin-bottom: 8px; background: var(--b3-theme-background); }
.pz-ann-card .pz-ann-text { font-size: 12px; line-height: 1.5; margin-bottom: 6px; }
.pz-ann-card .pz-ann-meta { font-size: 11px; color: var(--b3-theme-on-surface-variant); margin-bottom: 6px; }
.pz-ann-card .pz-ann-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.pz-ann-card .pz-ann-actions button { font-size: 12px; padding: 2px 6px; }
.pz-ann-card .pz-ann-translation { font-size: 12px; line-height: 1.5; margin-bottom: 6px; padding: 6px 8px; border-left: 2px solid var(--b3-theme-primary); background: var(--b3-theme-surface-lighter); color: var(--b3-theme-on-surface-variant); }
.pz-translation-popup { position: fixed; z-index: 99998; width: min(380px, calc(100vw - 24px)); max-height: min(70vh, 520px); display: flex; flex-direction: column; background: var(--b3-theme-background); border: 1px solid var(--b3-border-color); border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.28); overflow: hidden; }
.pz-translation-head { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--b3-border-color); font-size: 12px; }
.pz-translation-head span { color: var(--b3-theme-on-surface-variant); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pz-translation-close { margin-left: auto; border: 0; background: transparent; color: var(--b3-theme-on-surface); font-size: 18px; line-height: 1; cursor: pointer; padding: 0 2px; }
.pz-translation-body { overflow: auto; padding: 8px 10px; }
.pz-translation-source { font-size: 12px; line-height: 1.55; color: var(--b3-theme-on-surface-variant); padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px dashed var(--b3-border-color); white-space: pre-wrap; }
.pz-translation-result { font-size: 13px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.pz-translation-result.is-loading { color: var(--b3-theme-on-surface-variant); }
.pz-translation-result.is-error { color: var(--b3-theme-error); }
.pz-translation-actions { display: flex; justify-content: flex-end; gap: 6px; flex-wrap: wrap; padding: 8px 10px; border-top: 1px solid var(--b3-border-color); }
.pz-translation-actions button { font-size: 12px; padding: 3px 8px; border: 1px solid var(--b3-border-color); border-radius: 6px; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); cursor: pointer; }
.pz-translation-actions button:hover { background: var(--b3-theme-surface-lighter); }
.pz-qa-panel { position: relative; z-index: 20; flex: 0 0 360px; width: 360px; height: 100%; display: flex; flex-direction: column; min-height: 0; overflow: hidden; border-left: 1px solid var(--b3-border-color); background: var(--b3-theme-background); }
.pz-qa-panel[hidden] { display: none; }
.pz-qa-resizer { position: absolute; z-index: 3; left: -3px; top: 0; bottom: 0; width: 6px; cursor: col-resize; }
.pz-qa-resizer:hover { background: color-mix(in srgb, var(--b3-theme-primary) 30%, transparent); }
.pz-qa-panel.is-floating .pz-qa-resizer { display: none; }
.pz-qa-panel.is-floating { position: absolute; z-index: 25; left: 30px; top: 30px; right: auto; bottom: auto; width: 380px; height: 560px; max-width: calc(100% - 16px); max-height: calc(100% - 16px); border: 1px solid var(--b3-border-color); border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.25); }
.pz-qa-resize-handle { display: none; position: absolute; z-index: 12; }
.pz-qa-panel.is-floating .pz-qa-resize-handle { display: block; }
.pz-qa-resize-handle.is-n { top: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.pz-qa-resize-handle.is-s { bottom: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.pz-qa-resize-handle.is-e { right: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.pz-qa-resize-handle.is-w { left: 0; top: 10px; bottom: 10px; width: 6px; cursor: ew-resize; }
.pz-qa-resize-handle.is-ne { right: 0; top: 0; width: 14px; height: 14px; cursor: nesw-resize; }
.pz-qa-resize-handle.is-nw { left: 0; top: 0; width: 14px; height: 14px; cursor: nwse-resize; }
.pz-qa-resize-handle.is-se { right: 0; bottom: 0; width: 14px; height: 14px; cursor: nwse-resize; }
.pz-qa-resize-handle.is-sw { left: 0; bottom: 0; width: 14px; height: 14px; cursor: nesw-resize; }
.pz-qa-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--b3-border-color); cursor: default; }
.pz-qa-project-bar { display:flex; align-items:center; gap:5px; padding:5px 9px; border-bottom:1px solid var(--b3-border-color); font-size:11px; }
.pz-qa-project-bar span { white-space:nowrap; color:var(--b3-theme-on-surface-variant); }
.pz-qa-project-bar select { min-width:0; flex:1; height:26px; border:1px solid var(--b3-border-color); border-radius:5px; background:var(--b3-theme-surface); color:var(--b3-theme-on-surface); }
.pz-qa-project-bar button { height:26px; padding:0 6px; border:1px solid var(--b3-border-color); border-radius:5px; background:var(--b3-theme-surface); color:var(--b3-theme-on-surface); cursor:pointer; white-space:nowrap; }
.pz-qa-project-bar button:disabled { opacity:.45; cursor:default; }
/* Responsive knowledge dialog.
   - Width follows the window (a fixed 1120px dialog overflowed narrow windows).
   - Height is a window-relative block, and the inside is a flex column so the graph and the detail
     column FILL that block instead of using fixed 440/475px heights that forced an outer scrollbar
     and cut the relation section off. Only the detail column scrolls, and only when it must. */
.pz-knowledge-shell .b3-dialog__container { width:min(1120px, 94vw); height:min(800px, 90vh); max-height:90vh; box-sizing:border-box; display:flex; flex-direction:column; overflow:hidden; }
.pz-knowledge-shell .b3-dialog__body { display:flex; flex-direction:column; flex:1 1 0; min-height:0; overflow:hidden; }
.pz-knowledge-shell .b3-dialog__content.pz-knowledge-dialog { display:flex; flex-direction:column; flex:1 1 0; min-height:0; height:auto; max-height:none; overflow:hidden; max-width:100%; box-sizing:border-box; }
.pz-knowledge-shell .b3-dialog__action { flex:0 0 auto; }
/* SiYuan's dialog content wraps our markup in this plain div; it must join the flex chain or the
   toolbar/columns/history below it are laid out as blocks and overflow the dialog. */
.pz-knowledge-dialog > [data-role="knowledge-content"] { display:flex; flex-direction:column; gap:8px; flex:1 1 auto; min-height:0; height:100%; overflow:hidden; }
.pz-knowledge-toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:8px; flex:0 0 auto; }
.pz-knowledge-toolbar input { flex:1 1 160px; min-width:120px; }
.pz-knowledge-toolbar span { font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-knowledge-toolbar .pz-knowledge-save-error { color:var(--b3-theme-error); flex:1 1 100%; }
.pz-knowledge-save-error:empty { display:none; }
.pz-knowledge-members { flex:0 0 auto; margin:0; font-size:11px; border:1px solid var(--b3-border-color); border-radius:6px; padding:5px 8px; max-height:120px; overflow:auto; }
.pz-knowledge-members summary { cursor:pointer; }
.pz-knowledge-members div { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:3px 0; }
.pz-knowledge-members span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pz-knowledge-members button { flex:none; border:0; background:transparent; color:var(--b3-theme-primary); cursor:pointer; }
.pz-knowledge-candidates { flex:0 0 auto; max-height:min(300px, 38vh); overflow:auto; border:1px solid var(--b3-border-color); border-radius:6px; padding:5px 8px; font-size:12px; }
.pz-knowledge-candidates summary { cursor:pointer; font-weight:600; }
.pz-knowledge-candidate { padding:7px 2px; border-top:1px solid var(--b3-border-color); }
.pz-knowledge-candidate p { margin:4px 0; line-height:1.45; }
.pz-knowledge-candidate small { display:block; color:var(--b3-theme-on-surface-variant); }
.pz-knowledge-candidate-compare { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin:6px 0; }
.pz-knowledge-candidate-compare > div { min-width:0; padding:6px; border:1px solid var(--b3-border-color); border-radius:5px; }
.pz-knowledge-readonly { white-space:normal; overflow-wrap:anywhere; line-height:1.5; }
.pz-knowledge-readonly p { margin:4px 0; }
.pz-knowledge-candidate-compare .pz-knowledge-readonly { max-height:140px; overflow:auto; }
.pz-knowledge-candidate-compare .katex-display { margin:6px 0; overflow-x:auto; overflow-y:hidden; }
.pz-knowledge-candidate-sources { max-height:125px; overflow:auto; }
.pz-knowledge-candidate-sources > * { display:block; width:100%; text-align:left; margin:4px 0; }
.pz-knowledge-candidate button { margin:5px 6px 0 0; border:0; background:transparent; color:var(--b3-theme-primary); cursor:pointer; }
.pz-knowledge-candidate button:disabled { opacity:.5; cursor:not-allowed; }
.pz-knowledge-columns { display:grid; grid-template-columns:minmax(0, 1.6fr) minmax(0, 1fr); gap:10px; flex:1 1 auto; min-height:0; }
.pz-knowledge-columns.is-canvas-only { grid-template-columns:minmax(0, 1fr); }
.pz-knowledge-columns.is-canvas-only .pz-knowledge-detail { display:none; }
.pz-knowledge-canvas { border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-surface); overflow:hidden; min-width:0; min-height:0; display:flex; flex-direction:column; }
.pz-knowledge-canvas:focus-visible { outline:2px solid var(--b3-theme-primary); outline-offset:-2px; }
.pz-knowledge-canvas svg { display:block; width:100%; height:100%; min-height:0; flex:1 1 auto; }
.pz-knowledge-canvas small { display:block; flex:0 0 auto; padding:4px 8px; }
.pz-knowledge-graph-node { cursor:pointer; }
.pz-knowledge-graph-node:focus, .pz-knowledge-graph-node:focus-visible { outline:none !important; }
.pz-knowledge-graph-node:focus-visible circle { stroke:var(--b3-theme-primary); stroke-width:3; }
.pz-knowledge-graph-node circle { transition: r .12s ease, stroke .12s ease; }
.pz-knowledge-graph-node:hover circle { stroke:var(--b3-theme-primary); }
/* Halo behind labels so edges and other labels never make them unreadable. */
.pz-knowledge-graph-node text { font:11px sans-serif; fill:var(--b3-theme-on-surface); pointer-events:none; paint-order:stroke; stroke:var(--b3-theme-surface); stroke-width:3px; stroke-linejoin:round; }
.pz-knowledge-graph-node.is-selected text { font-weight:600; }
.pz-knowledge-graph-node.is-selected circle { stroke:var(--b3-theme-primary); stroke-width:3; }
.pz-knowledge-edge { fill:none; stroke-width:1.3; opacity:.45; transition:opacity .12s ease; }
.pz-knowledge-edge.is-candidate { stroke-dasharray:5 4; opacity:.36; }
.pz-knowledge-edge.is-active { opacity:.95; stroke-width:1.7; }
.pz-knowledge-detail { min-width:0; min-height:0; overflow:auto; border:1px solid var(--b3-border-color); border-radius:8px; padding:10px; font-size:12px; }
.pz-knowledge-detail h4 { margin:12px 0 5px; }
.pz-knowledge-fields { display:flex; flex-direction:column; gap:7px; }
.pz-knowledge-identity { display:flex; align-items:center; gap:7px; min-width:0; }
.pz-knowledge-kind { flex:none; color:var(--b3-theme-on-surface-light); white-space:nowrap; }
.pz-knowledge-identity [data-field="title"] { flex:1; min-width:0; box-sizing:border-box; }
.pz-knowledge-fields label { display:flex; flex-direction:column; gap:3px; }
.pz-knowledge-fields label:has(input[type="checkbox"]) { flex-direction:row; align-items:center; }
.pz-knowledge-fields textarea { width:100%; box-sizing:border-box; }
/* Knowledge content is read as rendered math/markdown and edited in place: clicking the rendered
   block reveals the Markdown/LaTeX source; leaving the editor saves and typesets it again. */
.pz-knowledge-body { display:block; }
.pz-knowledge-body-rendered { display:block; border:1px solid var(--b3-border-color); border-radius:5px; padding:6px 8px; background:var(--b3-theme-surface); max-height:240px; overflow:auto; line-height:1.6; font-size:12px; cursor:text; }
.pz-knowledge-body-rendered:hover, .pz-knowledge-body-rendered:focus-visible { border-color:var(--b3-theme-primary); outline:none; }
.pz-knowledge-body-rendered p { margin:0 0 6px; }
.pz-knowledge-body-rendered p:last-child, .pz-knowledge-body-rendered .katex-display:last-child { margin-bottom:0; }
.pz-knowledge-body-rendered .katex-display { margin:4px 0; }
.pz-knowledge-body-source { display:block; margin:0; }
/* The display:block rule above outranks the UA [hidden] { display:none }, so without this the
   rendered view and the source editor were both visible and the content appeared twice. */
.pz-knowledge-body-rendered[hidden], .pz-knowledge-body-source[hidden] { display:none !important; }
.pz-knowledge-toggle-all { border:0; background:transparent; color:var(--b3-theme-primary); cursor:pointer; font-size:11px; padding:0 2px; }
.pz-knowledge-candidate-meta small { color:var(--b3-theme-on-surface); opacity:.8; }
.pz-knowledge-candidate-meta p { margin:4px 0; font-size:12px; }
.pz-knowledge-link-node { border:0; background:transparent; color:var(--b3-theme-primary); cursor:pointer; padding:0; font-size:inherit; text-align:left; }
.pz-knowledge-compare { width:100%; border-collapse:collapse; font-size:12px; }
.pz-knowledge-compare th, .pz-knowledge-compare td { border-bottom:1px solid var(--b3-border-color); padding:4px 6px; text-align:left; vertical-align:top; }
.pz-knowledge-compare th { font-weight:600; opacity:.8; }
/* Hidden boundary field keeps the pane compact; the add action reveals it in place. */
.pz-knowledge-conditions-add { display:flex; align-items:center; }
.pz-knowledge-legacy-formula { margin-top:8px; padding-top:6px; border-top:1px dashed var(--b3-border-color); }
.pz-knowledge-formulas { display:flex; flex-direction:column; gap:6px; }
.pz-knowledge-formula { border:1px solid var(--b3-border-color); border-radius:6px; padding:7px; overflow-wrap:anywhere; }
.pz-knowledge-formula-math { max-width:100%; overflow:auto; }
.pz-knowledge-formula p { margin:5px 0; }
.pz-knowledge-formula small, .pz-knowledge-formula-add small { display:block; color:var(--b3-theme-on-surface-variant); }
.pz-knowledge-formula button { margin:5px 6px 0 0; border:0; background:transparent; color:var(--b3-theme-primary); cursor:pointer; }
.pz-knowledge-formula-add { border:1px solid var(--b3-border-color); border-radius:6px; padding:7px; }
.pz-knowledge-formula-add summary { cursor:pointer; }
.pz-knowledge-formula-add label { display:flex; flex-direction:column; gap:3px; margin:7px 0; }
.pz-knowledge-formula-edit label { display:flex; flex-direction:column; gap:3px; margin:7px 0; }
.pz-knowledge-formula-add textarea { width:100%; box-sizing:border-box; }
.pz-knowledge-formula-edit textarea { width:100%; box-sizing:border-box; }
.pz-knowledge-formula-preview { max-width:100%; overflow:auto; }
.pz-knowledge-evidence { min-width:0; }
.pz-knowledge-evidence button { display:block; width:100%; max-width:100%; text-align:left; margin:4px 0; padding:5px; border:1px solid var(--b3-border-color); border-radius:5px; background:var(--b3-theme-surface-lighter); color:var(--b3-theme-on-surface); cursor:pointer; overflow-wrap:anywhere; word-break:break-word; }
.pz-knowledge-source-item { border-bottom:1px solid var(--b3-border-color); padding-bottom:5px; }
.pz-knowledge-source-item details { padding:1px 4px 4px; color:var(--b3-theme-on-surface-variant); }
.pz-knowledge-source-item summary { cursor:pointer; }
.pz-knowledge-source-item select { width:100%; margin-top:4px; }
.pz-knowledge-link { display:flex; gap:4px; margin-top:10px; }
.pz-knowledge-link select { min-width:0; flex:1; }
.pz-knowledge-link input { min-width:0; flex:1; }
.pz-knowledge-relation { min-width:0; margin:5px 0; padding:7px 9px; border:1px solid var(--b3-border-color); border-radius:7px; background:var(--b3-theme-surface); }
.pz-knowledge-relation-head { display:flex; align-items:center; gap:7px; min-width:0; height:22px; }
.pz-knowledge-relation-type { flex:none; font-size:10px; line-height:18px; padding:0 5px; border-radius:4px; color:var(--b3-theme-primary); background:var(--b3-theme-primary-lightest); }
.pz-knowledge-relation-head .pz-knowledge-link-node { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600; }
.pz-knowledge-relation-state { flex:none; color:var(--b3-theme-on-surface-variant); font-size:10px; white-space:nowrap; }
.pz-knowledge-relation-condition, .pz-knowledge-relation-boundary { display:flex; gap:7px; min-width:0; white-space:nowrap; overflow:hidden; font-size:11px; line-height:19px; color:var(--b3-theme-on-surface-variant); }
.pz-knowledge-relation-condition > span:first-child, .pz-knowledge-relation-boundary > span:first-child { flex:none; }
.pz-knowledge-relation-condition-text, .pz-knowledge-relation-boundary > span:last-child { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pz-knowledge-relation-condition-text .katex-display, .pz-knowledge-relation-boundary .katex-display { display:inline-block; margin:0; }
.pz-knowledge-relation details { margin-top:3px; font-size:11px; }
.pz-knowledge-relation details > summary { width:max-content; max-width:100%; color:var(--b3-theme-on-surface-variant); cursor:pointer; }
.pz-knowledge-relation-detail { display:grid; gap:5px; padding-top:7px; }
.pz-knowledge-relation-actions { display:flex; gap:12px; justify-content:flex-end; }
.pz-knowledge-relation button { flex:none; border:0; color:var(--b3-theme-primary); background:transparent; cursor:pointer; padding:0; }
.pz-knowledge-history { flex:0 0 auto; max-height:110px; overflow:auto; font-size:11px; }
.pz-knowledge-history div { padding:4px 0; border-bottom:1px solid var(--b3-border-color); overflow-wrap:anywhere; word-break:break-word; }
.pz-knowledge-history button { float:right; }
.pz-qa-panel.is-floating .pz-qa-head { cursor: move; }
.pz-qa-head > div:first-child { display: flex; flex-direction: column; min-width: 0; }
.pz-qa-head strong { font-size: 13px; }
.pz-qa-head small { color: var(--b3-theme-on-surface-variant); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pz-qa-session-list { position: absolute; z-index: 8; left: 8px; right: 8px; top: 44px; bottom: 8px; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); box-shadow: 0 8px 24px rgba(0,0,0,.2); }
.pz-qa-session-list[hidden] { display: none; }
.pz-qa-session-list.is-drawer { position: absolute; left: auto; top: 0; bottom: 0; width: 270px; max-width: 45%; border-radius: 8px 0 0 8px; }
.pz-qa-sessions-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-bottom: 1px solid var(--b3-border-color); font-size: 12px; }
.pz-qa-sessions-head-actions { display: flex; align-items: center; gap: 5px; }
.pz-qa-sessions-head-actions button { border: 0; background: transparent; color: var(--b3-theme-on-surface); cursor: pointer; font-size: 11px; padding: 1px 3px; }
.pz-qa-sessions-head-actions button:first-child:not(:last-child) { color: var(--b3-theme-error, #d9534f); }
.pz-qa-session-group { padding: 7px 12px 3px; color: var(--b3-theme-on-surface-variant); font-size: 10px; }
.pz-qa-session-card.is-selected { border-color: var(--b3-theme-primary); background: color-mix(in srgb, var(--b3-theme-primary) 10%, var(--b3-theme-background)); }
.pz-qa-session-check { margin-right: 5px; color: var(--b3-theme-primary); }
.pz-qa-session-rename { width: 100%; box-sizing: border-box; padding: 2px 4px; border: 1px solid var(--b3-theme-primary); border-radius: 4px; background: var(--b3-theme-background); color: var(--b3-theme-on-background); font-size: 12px; }
.pz-qa-session-empty { padding: 24px 10px; text-align: center; color: var(--b3-theme-on-surface-variant); font-size: 12px; }
.pz-qa-sessions-head button { border: 0; background: transparent; color: var(--b3-theme-on-surface); cursor: pointer; font-size: 14px; }
.pz-qa-session-new { margin: 7px 8px 4px; padding: 5px; border: 1px dashed var(--b3-border-color); border-radius: 5px; background: transparent; color: var(--b3-theme-primary); cursor: pointer; font-size: 12px; }
.pz-qa-session-card { margin: 4px 7px; padding: 6px 7px; border: 1px solid transparent; border-radius: 6px; background: var(--b3-theme-surface); }
.pz-qa-session-card.is-active { border-color: var(--b3-theme-primary); }
.pz-qa-session-main { display: flex; flex-direction: column; width: 100%; gap: 2px; padding: 0; border: 0; background: transparent; color: var(--b3-theme-on-surface); text-align: left; cursor: pointer; }
.pz-qa-session-main strong { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pz-qa-session-main small { font-size: 10px; color: var(--b3-theme-on-surface-variant); }
.pz-qa-session-actions { display: flex; gap: 5px; justify-content: flex-end; margin-top: 3px; opacity: 0; transition: opacity .12s; }
.pz-qa-session-card:hover .pz-qa-session-actions { opacity: 1; }
.pz-qa-session-actions button { border: 0; background: transparent; color: var(--b3-theme-on-surface-variant); cursor: pointer; font-size: 10px; }
.pz-qa-session-actions button:hover { color: var(--b3-theme-primary); }
.pz-qa-context-menu { position: fixed; z-index: 1000020; min-width: 150px; padding: 5px; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); box-shadow: 0 8px 24px rgba(0,0,0,.24); }
.pz-qa-context-menu button { display: block; width: 100%; padding: 6px 9px; border: 0; border-radius: 5px; background: transparent; color: var(--b3-theme-on-surface); text-align: left; font-size: 12px; cursor: pointer; }
.pz-qa-context-menu button:hover { background: var(--b3-theme-surface-lighter); }
.pz-qa-context-menu button.is-danger { color: var(--b3-theme-error, #d9534f); }
.pz-qa-text-menu { min-width: 130px; }
.pz-qa-turn-rail { position: absolute; z-index: 5; right: 4px; left: auto; top: 54px; bottom: 132px; width: 18px; display: flex; flex-direction: column; justify-content: center; align-items: flex-end; gap: 6px; pointer-events: auto; padding: 2px 3px 2px 0; }
.pz-qa-turn-rail[hidden] { display: none; }
.pz-qa-turn-marker { position: relative; z-index: 1; flex: 0 0 auto; width: 12px; height: 2px; padding: 0; border: 0; border-radius: 1px; background: var(--b3-theme-on-surface); cursor: pointer; pointer-events: auto; opacity: .42; transition: width .12s, height .12s, opacity .12s, background .12s; }
.pz-qa-turn-marker:hover, .pz-qa-turn-marker.is-active { width: 18px; height: 3px; opacity: 1; background: var(--b3-theme-on-background); }
.pz-qa-turn-marker::after { content: attr(data-preview); position: absolute; z-index: 20; right: 18px; left: auto; top: 50%; transform: translateY(-50%); width: 230px; max-height: 90px; overflow: hidden; padding: 7px 8px; border: 1px solid var(--b3-border-color); border-radius: 6px; background: var(--b3-theme-background); color: var(--b3-theme-on-surface); box-shadow: 0 6px 20px rgba(0,0,0,.22); font-size: 11px; line-height: 1.45; white-space: normal; opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .12s; }
.pz-qa-turn-marker:hover::after { opacity: 1; visibility: visible; }
.pz-qa-head-actions { display: flex; gap: 4px; }
.pz-qa-head-actions button { border: 0; background: transparent; color: var(--b3-theme-on-surface); cursor: pointer; font-size: 12px; padding: 2px 4px; }
.pz-qa-messages { flex: 1; min-height: 0; overflow: auto; padding: 10px 28px 10px 10px; display: flex; flex-direction: column; gap: 8px; }
.pz-qa-empty { color: var(--b3-theme-on-surface-variant); font-size: 12px; line-height: 1.6; padding: 20px 6px; text-align: center; }
.pz-qa-message { max-width: 92%; padding: 8px 10px; border-radius: 9px; font-size: 13px; line-height: 1.6; }
.pz-qa-message.is-user { align-self: flex-end; background: var(--b3-theme-primary); color: #fff; }
.pz-qa-message.is-assistant { align-self: flex-start; background: var(--b3-theme-surface); color: var(--b3-theme-on-background); }
.pz-qa-text { white-space: pre-wrap; word-break: break-word; user-select: text; cursor: text; }
.pz-qa-message.is-assistant .pz-qa-text { white-space: normal; }
.pz-qa-text > :first-child { margin-top: 0; }
.pz-qa-text > :last-child { margin-bottom: 0; }
.pz-qa-text p { margin: 4px 0; }
.pz-qa-text a { color: var(--b3-theme-primary); text-decoration: none; }
.pz-qa-text a:hover { text-decoration: underline; }
.pz-qa-text u { text-decoration: none; }
.pz-qa-text h1, .pz-qa-text h2, .pz-qa-text h3, .pz-qa-text h4 { color: var(--b3-theme-on-background); }
.pz-qa-text ul, .pz-qa-text ol { margin: 4px 0; padding-left: 20px; }
.pz-qa-text li { margin: 2px 0; }
.pz-qa-text h1, .pz-qa-text h2, .pz-qa-text h3, .pz-qa-text h4 { margin: 8px 0 4px; line-height: 1.35; }
.pz-qa-text h1 { font-size: 16px; }
.pz-qa-text h2 { font-size: 15px; }
.pz-qa-text h3, .pz-qa-text h4 { font-size: 14px; }
.pz-qa-text code { padding: 1px 4px; border-radius: 3px; background: var(--b3-theme-surface-lighter); font-family: monospace; font-size: .92em; }
.pz-qa-text pre { margin: 6px 0; padding: 7px 8px; overflow: auto; border-radius: 5px; background: var(--b3-theme-surface-lighter); }
.pz-qa-text pre code { padding: 0; background: transparent; }
.pz-qa-text blockquote { margin: 5px 0; padding-left: 8px; border-left: 2px solid var(--b3-border-color); color: var(--b3-theme-on-surface-variant); }
.pz-qa-text table { border-collapse: collapse; margin: 6px 0; }
.pz-qa-text th, .pz-qa-text td { border: 1px solid var(--b3-border-color); padding: 3px 6px; }
.pz-qa-text .katex, .pz-qa-text [data-type="inline-math"], .pz-qa-text [data-type="math-block"] { font-size: 1.02em; }
.pz-qa-sources { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; font-size: 11px; color: var(--b3-theme-on-surface-variant); }
.pz-qa-message.is-user .pz-qa-sources { color: rgba(255,255,255,.8); }
.pz-qa-sources a { color: var(--b3-theme-primary); margin-right: 4px; }
.pz-qa-message-actions { display: flex; gap: 5px; margin-top: 6px; }
.pz-qa-message-actions button { border: 1px solid var(--b3-border-color); border-radius: 5px; background: var(--b3-theme-background); color: var(--b3-theme-on-surface); font-size: 11px; padding: 2px 6px; cursor: pointer; }
.pz-qa-message-files { margin-top: 4px; font-size: 11px; opacity: .78; }
.pz-qa-message.is-jump-highlight { outline: 2px solid var(--b3-theme-primary); outline-offset: 2px; }
.pz-qa-jump-menu { position: absolute; z-index: 6; left: 10px; right: 10px; top: 42px; max-height: 70%; display: flex; flex-direction: column; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); box-shadow: 0 10px 28px rgba(0,0,0,.24); overflow: hidden; }
.pz-qa-jump-title { padding: 8px 10px; font-size: 12px; font-weight: 600; border-bottom: 1px solid var(--b3-border-color); }
.pz-qa-jump-list { overflow: auto; padding: 5px; }
.pz-qa-jump-item { display: flex; flex-direction: column; width: 100%; gap: 2px; text-align: left; padding: 6px 7px; border: 0; border-radius: 5px; background: transparent; color: var(--b3-theme-on-surface); cursor: pointer; }
.pz-qa-jump-item:hover { background: var(--b3-theme-surface-lighter); }
.pz-qa-jump-item strong { color: var(--b3-theme-primary); font-size: 11px; }
.pz-qa-jump-item span { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pz-qa-jump-item small { font-size: 10px; color: var(--b3-theme-on-surface-variant); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pz-qa-jump-empty { padding: 15px 8px; font-size: 12px; color: var(--b3-theme-on-surface-variant); text-align: center; }
.pz-qa-jump-close { margin: 5px 10px 8px; align-self: flex-end; border: 0; background: transparent; color: var(--b3-theme-primary); cursor: pointer; font-size: 12px; }
.pz-qa-loading { color: var(--b3-theme-on-surface-variant); font-style: italic; }
.pz-qa-attachments { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 10px; }
/* Attached selection banner: shows which passage the question is grounded in. */
.pz-qa-selection { display: flex; align-items: flex-start; gap: 6px; margin: 0 10px 6px; padding: 6px 8px; border-left: 2px solid var(--b3-theme-primary); background: var(--b3-theme-surface); border-radius: 4px; font-size: 11px; line-height: 1.45; }
.pz-qa-selection[hidden] { display: none; }
.pz-qa-selection-label { flex: 0 0 auto; color: var(--b3-theme-primary); font-weight: 600; }
.pz-qa-selection-text { flex: 1 1 auto; min-width: 0; color: var(--b3-theme-on-surface-variant); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.pz-qa-selection-clear { flex: 0 0 auto; border: 0; background: transparent; cursor: pointer; color: var(--b3-theme-on-surface-variant); font-size: 14px; line-height: 1; padding: 0 2px; }
.pz-qa-selection-clear:hover { color: var(--b3-theme-error, #d9534f); }
.pz-qa-selection-locate, .pz-qa-selection-pin { flex: 0 0 auto; border: 0; background: transparent; cursor: pointer; color: var(--b3-theme-primary); font-size: 11px; line-height: 1.2; padding: 0 2px; }
.pz-qa-selection-pin { color: var(--b3-theme-on-surface-variant); }
.pz-qa-selection-pin:hover, .pz-qa-selection-locate:hover { text-decoration: underline; }
/* Flashed match when the banner's 定位 button jumps to the passage. */
.pz-qa-passage-flash { background: var(--b3-theme-primary-lightest, rgba(53, 120, 255, 0.28)); border-radius: 2px; }
.pz-qa-message.is-failed .pz-qa-text { opacity: 0.75; }
.pz-qa-failed { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 11px; color: var(--b3-theme-error, #d9534f); }
.pz-qa-failed button { border: 1px solid var(--b3-border-color); border-radius: 5px; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); cursor: pointer; font-size: 11px; padding: 1px 8px; }
.pz-qa-sources.is-unverified { color: var(--b3-theme-on-surface-variant); font-style: italic; }
.pz-qa-attachment-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 2px 6px; border-radius: 5px; background: var(--b3-theme-surface); font-size: 11px; }
.pz-qa-attachment-chip button { border: 0; background: transparent; color: var(--b3-theme-on-surface-variant); cursor: pointer; }
.pz-qa-composer { padding: 8px 10px 10px; border-top: 1px solid var(--b3-border-color); }
.pz-qa-composer textarea { width: 100%; min-height: 58px; max-height: 150px; resize: vertical; box-sizing: border-box; border: 1px solid var(--b3-border-color); border-radius: 6px; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); padding: 6px 8px; font-size: 13px; }
.pz-qa-composer-actions { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
.pz-qa-composer-actions select { min-width: 0; flex: 1; font-size: 11px; }
.pz-qa-composer-actions button, .pz-qa-composer-actions select { height: 28px; border: 1px solid var(--b3-border-color); border-radius: 5px; background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); font-size: 12px; padding: 0 7px; box-sizing: border-box; }
.pz-qa-composer-actions button { cursor: pointer; }
.pz-qa-composer-actions button:hover { background: var(--b3-theme-surface-lighter); }
.pz-qa-composer-actions button.pz-primary { background: var(--b3-theme-primary); color: #fff; border-color: transparent; }
[custom-qa-block="true"] { border: 1px solid var(--b3-border-color) !important; border-left: 1px solid var(--b3-border-color) !important; border-radius: 8px !important; background: color-mix(in srgb, var(--b3-theme-background) 92%, var(--b3-theme-primary) 8%) !important; padding: 9px 12px !important; }
[custom-qa-block="true"] > .p:first-child [data-type="strong"] { color: var(--b3-theme-primary) !important; }
[custom-qa-block="true"] > .p:nth-of-type(2) [data-type="strong"] { color: #3b82f6 !important; }
[custom-qa-block="true"] > .p:nth-of-type(4) [data-type="strong"] { color: #16a34a !important; }
.pz-qa-preview { margin-top: 10px; padding: 10px 12px; border: 1px solid #d7dcef; border-radius: 8px; background: #f7f8fd; font-size: 13px; line-height: 1.6; }
.pz-qa-preview-title { margin-bottom: 6px; font-weight: 700; color: #4f63d2; }
.pz-qa-preview-q { margin-bottom: 6px; color: #2563eb; }
.pz-qa-preview-a { color: #15803d; }
.pz-qa-preview strong { margin-right: 6px; }
.pz-settings-shell { display: flex; height: min(720px, 72vh); max-height: none; min-height: 0; box-sizing: border-box; }
.pz-settings-nav { width: 168px; flex: 0 0 168px; display: flex; flex-direction: column; gap: 3px; padding: 12px 8px; overflow: auto; border-right: 1px solid var(--b3-border-color); background: var(--b3-theme-surface); box-sizing: border-box; }
.pz-settings-nav button { display: block; width: 100%; text-align: left; padding: 8px 10px; border: 0; border-radius: 6px; background: transparent; color: var(--b3-theme-on-surface-variant); cursor: pointer; font-size: 13px; }
.pz-settings-nav button:hover { background: var(--b3-theme-surface-lighter); color: var(--b3-theme-on-surface); }
.pz-settings-nav button.is-active { background: var(--b3-theme-primary); color: #fff; }
.pz-settings-pages { flex: 1; min-width: 0; height: 100%; max-height: none; overflow: auto; padding: 14px 18px; scrollbar-gutter: stable; box-sizing: border-box; }
.pz-settings-page { display: none; }
.pz-settings-page.is-active { display: block; }
.pz-settings-dialog { display: flex; flex-direction: column; height: 100%; }
.pz-settings-dialog [hidden] { display: none !important; }
.pz-settings-searchbar { padding: 10px 14px 0; position: relative; }
.pz-settings-search-results { position: absolute; left: 14px; right: 14px; top: 44px; z-index: 20; max-height: 300px; overflow: auto; padding: 4px; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); box-shadow: 0 8px 24px rgba(0,0,0,.18); display: flex; flex-direction: column; }
.pz-settings-search-hit { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; border: 0; background: transparent; padding: 7px 8px; border-radius: 6px; cursor: pointer; font-size: 12px; color: var(--b3-theme-on-background); }
.pz-settings-search-hit:hover { background: var(--b3-theme-surface-lighter); }
.pz-settings-search-page { flex: 0 0 auto; font-size: 11px; color: var(--b3-theme-primary); white-space: nowrap; }
.pz-settings-banner { display: flex; align-items: center; gap: 10px; margin: 8px 14px 0; padding: 6px 10px; border: 1px solid #e6b45c; border-radius: 8px; background: #fff7e6; color: #8a5a00; font-size: 12px; }
.pz-settings-apply { padding: 2px 10px; }
.pz-settings-dialog .is-search-hit { outline: 2px solid var(--b3-theme-primary); outline-offset: 2px; border-radius: 6px; }
.pz-subtabs { display: flex; gap: 4px; margin-bottom: 10px; background: var(--b3-theme-surface-lighter); padding: 3px; border-radius: 8px; }
.pz-subtabs button { border: 0; background: transparent; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 12px; color: var(--b3-theme-on-surface-variant); }
.pz-subtabs button.is-active { background: var(--b3-theme-background); color: var(--b3-theme-on-background); font-weight: 600; box-shadow: 0 0 0 1px var(--b3-border-color); }
.pz-subpage { display: none; }
.pz-subpage.is-active { display: block; }
.pz-help { margin-top: 2px; font-size: 11px; line-height: 1.5; color: var(--b3-theme-on-surface-variant); }
.pz-service-list { display: flex; flex-direction: column; gap: 6px; }
.pz-service-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-surface); }
.pz-service-row .b3-button { font-size: 11px; padding: 2px 8px; }
.pz-ocr-section { margin: 0 0 12px; padding: 11px 12px; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-surface); }
.pz-ocr-section-title { margin-bottom: 10px; font-weight: 600; color: var(--b3-theme-on-background); }
.pz-ocr-advanced { margin: 0 0 12px; padding: 10px 12px; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-surface); }
.pz-ocr-advanced summary { cursor: pointer; font-weight: 600; }
.pz-ocr-advanced[open] summary { margin-bottom: 8px; }
.pz-ocr-section[hidden], .pz-ocr-advanced[hidden] { display: none !important; }
.pz-ocr-actions { display: flex; gap: 6px; margin: 10px 0 6px; }
.pz-pdf2zh-hud { position: fixed; right: 18px; bottom: 24px; z-index: 99999; display: flex; align-items: flex-end; justify-content: flex-end; pointer-events: none; font-size: 12px; }
.pz-pdf2zh-hud > * { pointer-events: auto; }
.pz-pdf2zh-ring { --pz-progress: 0; width: 38px; height: 38px; border-radius: 50%; border: 0; padding: 0; cursor: pointer; color: var(--b3-theme-on-background); background: conic-gradient(var(--b3-theme-primary) calc(var(--pz-progress) * 1%), color-mix(in srgb, var(--b3-theme-primary) 16%, transparent) 0); position: relative; opacity: .68; filter: drop-shadow(0 2px 7px rgba(0,0,0,.2)); }
.pz-pdf2zh-ring::before { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: color-mix(in srgb, var(--b3-theme-background) 82%, transparent); }
.pz-pdf2zh-ring span { position: relative; z-index: 1; font-size: 9px; font-weight: 600; }
.pz-pdf2zh-hud.is-indeterminate .pz-pdf2zh-ring { background: conic-gradient(from 0deg, var(--b3-theme-primary) 0 28%, color-mix(in srgb, var(--b3-theme-primary) 16%, transparent) 28% 100%); animation: pz-pdf2zh-spin 1.1s linear infinite; }
.pz-pdf2zh-hud[data-state="success"] .pz-pdf2zh-ring { background: #3fbf7f; opacity: 1; }
.pz-pdf2zh-hud[data-state="error"] .pz-pdf2zh-ring { background: var(--b3-theme-error); opacity: 1; }
.pz-pdf2zh-hud[data-state="error"] .pz-pdf2zh-ring span { color: #fff; }
.pz-pdf2zh-panel { width: min(420px, calc(100vw - 44px)); max-height: 45vh; margin-right: 8px; padding: 8px 10px; overflow: auto; border: 1px solid var(--b3-border-color); border-radius: 8px; background: color-mix(in srgb, var(--b3-theme-background) 94%, transparent); box-shadow: 0 8px 24px rgba(0,0,0,.22); }
.pz-pdf2zh-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.pz-pdf2zh-panel-head button { border: 0; background: transparent; color: var(--b3-theme-on-surface); cursor: pointer; font-size: 18px; line-height: 1; }
.pz-pdf2zh-panel-status { white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
.pz-pdf2zh-panel-log { margin-top: 6px; padding-top: 6px; border-top: 1px dashed var(--b3-border-color); max-height: 25vh; overflow: auto; white-space: pre-wrap; word-break: break-word; color: var(--b3-theme-on-surface-variant); font-size: 11px; }
@keyframes pz-pdf2zh-spin { to { transform: rotate(360deg); } }
.pz-float { position: fixed; z-index: 99999; display: flex; align-items: center; flex-wrap: wrap; max-width: min(560px, 92vw); gap: 5px; background: var(--b3-theme-surface); border: 1px solid var(--b3-border-color); box-shadow: 0 4px 18px rgba(0,0,0,.25); border-radius: 8px; padding: 6px; }
.pz-float .pz-format-select { max-width: 118px; font-size: 11px; border: 1px solid var(--b3-border-color); border-radius: 5px; background: var(--b3-theme-background); color: var(--b3-theme-on-surface); padding: 2px; }
.pz-float .pz-swatch { width: 18px; height: 18px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; padding: 0; }
.pz-float .pz-swatch.is-active { border-color: var(--b3-theme-on-background); }
.pz-float button.pz-primary { background: var(--b3-theme-primary); color: #fff; border-color: transparent; }
.pz-edit-menu { position: fixed; z-index: 100000; display:flex; align-items:center; gap:6px; padding:7px; border:1px solid var(--b3-border-color); border-radius:10px; background:var(--b3-theme-surface); box-shadow:0 6px 24px rgba(0,0,0,.28); }
.pz-edit-menu button { display:grid; place-items:center; border:0; background:transparent; cursor:pointer; }
.pz-edit-menu .pz-edit-swatch { width:24px; height:24px; padding:0; border-radius:50%; background:var(--pz-edit-color); box-shadow:inset 0 0 0 1px rgba(0,0,0,.16); }
.pz-edit-menu .pz-edit-swatch.is-none { background:linear-gradient(135deg,transparent 44%,#999 45%,#999 55%,transparent 56%); border:1px solid var(--b3-border-color); }
.pz-edit-menu .pz-edit-swatch.is-active { outline:2px solid var(--b3-theme-primary); outline-offset:2px; }
.pz-edit-menu .is-danger { width:26px; height:26px; margin-left:3px; padding:4px; border-left:1px solid var(--b3-border-color); border-radius:0 5px 5px 0; color:var(--b3-theme-error); }
.pz-edit-menu .is-danger svg { width:18px; height:18px; }
.pz-edit-menu button:hover { filter:brightness(.92); background-color:var(--b3-list-hover); }
.pz-flash { animation: pzFlash 1.8s ease-out; }
@keyframes pzFlash { 0% { box-shadow: 0 0 0 3px rgba(255, 210, 0, .95); } 100% { box-shadow: 0 0 0 18px rgba(255, 210, 0, 0); } }
.pz-dock { height: 100%; display: flex; flex-direction: column; padding: 10px; gap: 9px; overflow: hidden; box-sizing: border-box; }
.pz-dock h2 { margin: 0 0 2px; font-size: 16px; }
.pz-dock-head { display:flex; align-items:flex-start; justify-content:space-between; padding-bottom: 7px; border-bottom: 1px solid var(--b3-border-color); }
.pz-head-settings { width:28px; height:28px; padding:0 !important; border:0 !important; background:transparent !important; font-size:16px !important; }
.pz-dock .pz-row.pz-dock-actions { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:6px; }
.pz-dock-actions button { white-space:nowrap; padding:5px 2px !important; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; font-size:10px; min-width:0; }
.pz-dock-actions .pz-act-icon { font-size:13px; line-height:1; opacity:.85; }
.pz-dock-tabs { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:2px; padding:3px; border-radius:8px; background:var(--b3-theme-surface); }
.pz-dock-tabs button { min-width:0; border:0 !important; background:transparent !important; padding:6px 2px !important; color:var(--b3-theme-on-surface-variant); font-size:12px !important; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pz-dock-tabs button span { margin-left:2px; font-size:10px; opacity:.7; }
.pz-dock-tabs button.is-active { background:var(--b3-theme-background) !important; color:var(--b3-theme-primary); box-shadow:0 1px 4px rgba(0,0,0,.12); font-weight:600; }
.pz-zotero-summary { display:flex; align-items:baseline; gap:6px; min-width:0; overflow:hidden; white-space:nowrap; }
.pz-view-heading > .pz-zotero-head-actions { display:flex; flex-direction:row; flex-wrap:nowrap; align-items:center; gap:5px; flex:0 0 auto; }
.pz-zotero-head-actions button { width:58px; height:24px; padding:0 !important; display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box; }
.pz-dock button.pz-zotero-status-btn { cursor:default; pointer-events:none; }
.pz-dock button.pz-zotero-status-btn.is-online { background:rgba(52,211,153,.18) !important; border-color:#34d399 !important; color:#0f9d63 !important; }
.pz-dock button.pz-zotero-status-btn.is-offline { background:rgba(245,158,11,.18) !important; border-color:#f59e0b !important; color:#b45309 !important; }
.pz-dock button.pz-zotero-status-btn.is-off { background:rgba(148,163,184,.16) !important; border-color:#94a3b8 !important; color:#64748b !important; }
.pz-zotero-summary > span { overflow:hidden; text-overflow:ellipsis; }
.pz-dock-view { flex:1; min-height:0; display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.pz-view-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.pz-view-heading > div { min-width:0; display:flex; flex-direction:column; }
.pz-view-heading strong { font-size:13px; }
.pz-view-heading small { color:var(--b3-theme-on-surface-variant); font-size:10px; }
.pz-view-heading > button, .pz-view-heading-actions button { flex:0 0 auto; font-size:11px !important; padding:3px 7px !important; }
.pz-view-heading > .pz-view-heading-actions { display:flex; flex-direction:row; align-items:center; gap:5px; flex:0 0 auto; }
.pz-dock-runtime { font-size: 12px; color: var(--b3-theme-on-surface-variant); }
.pz-dock-runtime summary { cursor: pointer; }
.pz-dock-filters { display: flex; flex-direction: column; gap: 6px; }
.pz-count { display: inline-flex; min-width: 20px; justify-content: center; border-radius: 10px; padding: 0 6px; background: var(--b3-theme-surface-lighter); }
.pz-pagination { display: flex; justify-content: center; align-items: center; gap: 10px; font-size: 12px; }
.pz-pagination button:disabled { opacity: .4; }
.pz-dock .pz-muted { color: var(--b3-theme-on-surface-variant); font-size: 12px; line-height: 1.5; }
.pz-dock .pz-status { border-radius: 6px; padding: 6px 8px; font-size: 12px; line-height: 1.5; }
.pz-dock .pz-status.ok { background: rgba(60, 180, 100, .16); }
.pz-dock .pz-status.err { background: rgba(220, 80, 80, .16); }
.pz-dock .pz-row { display: flex; gap: 8px; flex-wrap: wrap; }
.pz-dock .pz-list { display: flex; flex-direction: column; gap: 5px; min-height:0; overflow:auto; padding-right:2px; }
.pz-dock .pz-zotero-list { flex:1 1 auto; min-height:0; }
.pz-dock .pz-list-item { flex:0 0 auto; text-align: left; border: 1px solid var(--b3-border-color); border-radius: 7px; padding: 5px 8px; cursor: pointer; background: var(--b3-theme-background); }
/* Thumbnail layout: the cover sits left, the text column shrinks instead of wrapping the cover. */
.pz-dock .pz-list-item.has-cover { display:flex; align-items:flex-start; gap:8px; }
.pz-dock .pz-item-cover { flex:0 0 auto; width:34px; height:44px; border-radius:4px; overflow:hidden; background:var(--b3-theme-surface); display:flex; align-items:center; justify-content:center; }
.pz-dock .pz-item-cover img { width:100%; height:100%; object-fit:cover; display:block; }
.pz-dock .pz-item-body { flex:1 1 auto; min-width:0; display:flex; flex-direction:column; gap:2px; }
/* Journal rank line (F2): quiet, one line, never wraps the row. */
.pz-dock .pz-item-rank { font-size:10px; color:var(--b3-theme-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
/* Bulk selection (F4): a tick marker and the action bar that appears once anything is ticked. */
.pz-dock .pz-item-check { flex:0 0 auto; width:14px; height:14px; margin-top:2px; border:1px solid var(--b3-border-color); border-radius:3px; display:flex; align-items:center; justify-content:center; font-size:10px; line-height:1; color:var(--b3-theme-background); background:var(--b3-theme-background); }
.pz-dock .pz-list-item.is-checked { border-color:var(--b3-theme-primary); background:color-mix(in srgb, var(--b3-theme-primary) 8%, var(--b3-theme-background)); }
.pz-dock .pz-list-item.is-checked .pz-item-check { background:var(--b3-theme-primary); border-color:var(--b3-theme-primary); }
.pz-bulk-bar { display:flex; align-items:center; gap:6px; padding:5px 8px; margin:4px 0; border:1px solid var(--b3-theme-primary); border-radius:7px; background:color-mix(in srgb, var(--b3-theme-primary) 10%, var(--b3-theme-background)); font-size:11px; }
.pz-bulk-bar[hidden] { display:none; }
.pz-bulk-count { flex:1 1 auto; color:var(--b3-theme-primary); font-weight:600; }
.pz-bulk-bar button { border:1px solid var(--b3-border-color); background:var(--b3-theme-background); border-radius:5px; padding:2px 8px; font-size:11px; cursor:pointer; }
.pz-bulk-bar button:hover { border-color:var(--b3-theme-primary); color:var(--b3-theme-primary); }
.pz-dock .pz-list-item:hover { border-color: var(--b3-theme-primary); }
.pz-dock .pz-list-item .pz-item-title { display:flex; align-items:flex-start; gap:5px; font-size: 12px; line-height: 1.3; }
.pz-dock .pz-item-foot { display:flex; align-items:center; gap:6px; margin-top: 2px; }
.pz-dock .pz-list-item .pz-item-meta { flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size: 10px; color: var(--b3-theme-on-surface-variant); }
.pz-dock .pz-list-item.is-current { border-color:var(--b3-theme-primary); background:color-mix(in srgb,var(--b3-theme-primary) 8%,var(--b3-theme-background)); }
.pz-dock .pz-list-item.is-pinned { box-shadow: inset 2px 0 0 var(--b3-theme-primary); }
.pz-dock .pz-item-progress { height: 2px; border-radius: 2px; margin: 3px 0 0; background: color-mix(in srgb, var(--b3-theme-primary) 14%, transparent); overflow: hidden; }
.pz-dock .pz-item-progress > span { display: block; height: 100%; border-radius: inherit; background: var(--b3-theme-primary); }
.pz-dock .pz-rating { flex:0 0 auto; display: inline-flex; gap: 1px; font-size: 10px; line-height: 1; color: var(--b3-theme-on-surface-variant); }
.pz-dock .pz-rating > i { font-style: normal; cursor: pointer; opacity: .3; }
.pz-dock .pz-rating > i.is-on { color: #f5a623; opacity: 1; }
.pz-dock .pz-rating > i:hover { opacity: .85; }
.pz-graph-dialog { display:flex; flex-direction:column; gap:8px; height:min(76vh, 860px); }
.pz-graph-dialog [hidden] { display:none !important; }
.pz-graph-top { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.pz-graph-seed { flex:1 1 320px; min-width:0; display:flex; flex-direction:column; gap:2px; font-size:12px; }
.pz-graph-seed span { color:var(--b3-theme-on-surface-variant); font-size:11px; }
.pz-graph-actions { display:flex; gap:6px; flex-wrap:wrap; }
.pz-graph-body { flex:1 1 auto; min-height:0; display:flex; gap:8px; }
.pz-graph-canvas { flex:1 1 auto; min-width:0; position:relative; border:1px solid var(--b3-border-color); border-radius:10px; background:var(--b3-theme-background); background-image:radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--b3-theme-on-background) 12%, transparent) 1px, transparent 0); background-size:24px 24px; overflow:hidden; cursor:grab; }
.pz-graph-canvas.is-panning, .pz-graph-canvas.is-panning svg { cursor:grabbing; }
.pz-graph-canvas svg { width:100%; height:100%; display:block; touch-action:none; }
.pz-graph-label { font-size:9.5px; fill:var(--b3-theme-on-surface); paint-order:stroke; stroke:var(--b3-theme-background); stroke-width:2.4px; stroke-linejoin:round; pointer-events:none; }
.pz-graph-node { cursor:grab; transition:opacity .2s ease, transform .2s ease; }
.pz-graph-node.is-dim { opacity:.1; }
.pz-graph-node.is-hover { opacity:1; }
.pz-graph-node circle { transform-box:fill-box; transform-origin:center; transition:transform .18s ease, stroke-width .18s ease; }
.pz-graph-node.is-hover circle { transform:scale(1.22); }
.pz-graph-node.is-selected circle { stroke:var(--b3-theme-primary); stroke-width:3; }
.pz-graph-node.is-seed circle { stroke:var(--b3-theme-primary); stroke-width:2.5; }
.pz-graph-node.is-entering { opacity:0; transform:translateY(8px); }
.pz-graph-edge { stroke:#94a3b8; fill:none; opacity:.5; transition:opacity .2s ease; }
.pz-graph-edge.is-similar { stroke:#cbd5e1; }
.pz-graph-edge.is-citation { stroke:#3b82f6; stroke-dasharray:4 3; }
.pz-graph-edge.is-structural { opacity:.03; }
.pz-graph-edge.is-dim { opacity:.03; }
.pz-graph-edge.is-lit { opacity:.7; }
.pz-graph-edge.is-structural.is-lit { opacity:.45; }
/* Dimmed by the year range filter: still visible, matching the filtered nodes' weight.
   Declared after the focus states so a filtered edge stays dim even when hovered/highlighted. */
.pz-graph-edge.is-filtered,
.pz-graph-edge.is-filtered.is-lit,
.pz-graph-edge.is-filtered.is-structural { opacity:.1; }
.pz-graph-side, .pz-graph-detail { flex:0 0 268px; overflow:auto; border:1px solid var(--b3-border-color); border-radius:10px; padding:10px; font-size:11px; }
.pz-graph-detail-title { font-weight:600; font-size:12px; line-height:1.4; margin-bottom:6px; }
.pz-graph-detail-meta { color:var(--b3-theme-on-surface-variant); margin-bottom:4px; }
.pz-graph-detail-actions { display:flex; gap:6px; margin-top:8px; flex-wrap:wrap; }
.pz-graph-side-title { font-weight:600; margin-bottom:6px; }
.pz-graph-side-title span { color:var(--b3-theme-on-surface-variant); }
.pz-graph-side-item { display:flex; flex-direction:column; gap:2px; width:100%; text-align:left; padding:5px 6px; border-radius:6px; border:1px solid transparent; background:transparent; cursor:pointer; }
.pz-graph-side-item:hover { background:var(--b3-theme-surface); border-color:var(--b3-border-color); }
.pz-graph-side-name { line-height:1.35; }
.pz-graph-side-meta { color:var(--b3-theme-on-surface-variant); font-size:10px; }
.pz-graph-hint, .pz-graph-loading, .pz-graph-error { padding:16px; color:var(--b3-theme-on-surface-variant); font-size:12px; }
.pz-graph-error { color:var(--b3-theme-error); }
.pz-graph-legend { display:flex; gap:16px; font-size:10px; color:var(--b3-theme-on-surface-variant); flex-wrap:wrap; }
.pz-graph-start { flex:1 1 auto; display:flex; align-items:center; justify-content:center; border:1px dashed var(--b3-border-color); border-radius:8px; min-height:320px; }
.pz-graph-start-inner { width:min(520px, 90%); display:flex; flex-direction:column; gap:8px; }
.pz-graph-start-title { font-size:16px; font-weight:600; }
.pz-graph-start-hint { font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-start-row { display:flex; gap:8px; }
.pz-graph-zoom { position:absolute; right:10px; top:10px; z-index:2; display:flex; flex-direction:column; gap:4px; }
.pz-graph-zoom button { width:26px; height:26px; border-radius:6px; border:1px solid var(--b3-border-color); background:var(--b3-theme-background); color:var(--b3-theme-on-background); cursor:pointer; line-height:1; }
.pz-graph-zoom button:hover { border-color:var(--b3-theme-primary); }
.pz-graph-tip { position:absolute; left:0; top:0; z-index:3; max-width:230px; display:flex; flex-direction:column; gap:2px; padding:6px 8px; border-radius:6px; border:1px solid var(--b3-border-color); background:var(--b3-theme-background); box-shadow:0 6px 18px rgba(0,0,0,.16); font-size:11px; line-height:1.4; pointer-events:none; will-change:transform; }
.pz-graph-tip span { color:var(--b3-theme-on-surface-variant); font-size:10px; }
.pz-graph-abstract { margin-top:6px; padding-top:6px; border-top:1px dashed var(--b3-border-color); color:var(--b3-theme-on-surface-variant); line-height:1.5; font-size:10px; }
.pz-graph-actions .is-active { border-color:var(--b3-theme-primary); color:var(--b3-theme-primary); }
.pz-graph-dialog { display:flex; flex-direction:column; gap:0; height:min(88vh, 1100px); min-height:min(88vh, 1100px); }
.pz-graph-dialog [hidden] { display:none !important; }
.pz-graph-header { display:flex; align-items:center; gap:12px; padding:4px 2px 10px; border-bottom:1px solid var(--b3-border-color); }
.pz-graph-seed { flex:1 1 auto; min-width:0; overflow:hidden; display:flex; flex-direction:column; gap:2px; font-size:12px; }
.pz-graph-seed span { color:var(--b3-theme-on-surface-variant); font-size:11px; }
.pz-graph-actions { display:flex; gap:6px; flex-wrap:wrap; }
.pz-graph-main { flex:1 1 auto; min-height:280px; display:grid; grid-template-columns:230px minmax(0,1fr) 270px; gap:10px; padding-top:10px; }
.pz-graph-left, .pz-graph-canvas, .pz-graph-detail { min-width:0; }
.pz-graph-dialog { overflow:hidden; max-width:100%; }
.pz-graph-left { display:flex; flex-direction:column; gap:10px; min-height:0; overflow:hidden; }
.pz-graph-left .pz-graph-side { flex:1 1 auto; }
.pz-graph-start { display:flex; flex-direction:column; align-items:stretch; justify-content:flex-start; gap:6px; padding:10px; border:1px solid var(--b3-border-color); border-radius:10px; background:var(--b3-theme-surface); flex:0 0 auto; min-height:0; }
.pz-graph-start-title { font-size:12px; font-weight:600; }
.pz-graph-start-row { display:flex; gap:6px; }
.pz-graph-start-row input { flex:1 1 auto; min-width:0; }
.pz-graph-start-hint { font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-main.is-empty { grid-template-columns:minmax(0,1fr); min-height:180px; }
.pz-graph-main.is-empty .pz-graph-left, .pz-graph-main.is-empty .pz-graph-detail { display:none; }
.pz-graph-start-overlay { position:absolute; inset:0; z-index:3; display:flex; align-items:center; justify-content:center; padding:24px; }
.pz-graph-canvas.has-data .pz-graph-start-overlay { display:none; }
.pz-graph-start { width:min(460px, 100%); padding:18px; background:var(--b3-theme-background); box-shadow:0 12px 40px rgba(0,0,0,.14); }
.pz-graph-generate { flex:0 0 auto; border:0; border-radius:6px; padding:5px 14px; background:var(--b3-theme-primary); color:#fff; font-size:12px; cursor:pointer; }
.pz-graph-generate:hover { filter:brightness(1.06); }
.pz-graph-side { display:flex; flex-direction:column; flex:1 1 auto; min-height:0; overflow:hidden; padding:8px; }
.pz-graph-detail-title, .pz-graph-detail-meta, .pz-graph-abstract, .pz-graph-row-title, .pz-graph-origin-title { word-break:normal; overflow-wrap:break-word; }
.pz-graph-canvas { position:relative; border:1px solid var(--b3-border-color); border-radius:10px; overflow:hidden; min-height:0; background:var(--b3-theme-background); background-image:radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--b3-theme-on-background) 10%, transparent) 1px, transparent 0); background-size:24px 24px; cursor:grab; }
.pz-graph-empty { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:24px; text-align:center; color:var(--b3-theme-on-surface-variant); font-size:12px; }
.pz-graph-canvas.has-data .pz-graph-empty { display:none; }
.pz-graph-detail { border:1px solid var(--b3-border-color); border-radius:10px; padding:10px; overflow:auto; font-size:11px; }
.pz-graph-legend { display:flex; flex-direction:column; gap:3px; padding:0 2px; font-size:10px; color:var(--b3-theme-on-surface-variant); flex:0 0 auto; }
.pz-graph-loading, .pz-graph-error { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:24px; text-align:center; font-size:12px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-origin { flex:0 0 auto; display:flex; flex-direction:column; gap:2px; padding:8px; margin-bottom:6px; border-bottom:1px solid var(--b3-border-color); background:color-mix(in srgb, var(--b3-theme-primary) 5%, transparent); border-radius:6px; cursor:pointer; }
.pz-graph-row.is-active, .pz-graph-origin.is-active { background:color-mix(in srgb, var(--b3-theme-primary) 12%, var(--b3-theme-background)); }
.pz-graph-origin-label { font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-origin-title { font-size:12px; font-weight:600; line-height:1.4; }
.pz-graph-origin-meta { display:flex; justify-content:space-between; gap:8px; font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-list { flex:1 1 auto; min-height:0; overflow:auto; display:flex; flex-direction:column; }
.pz-graph-row { display:flex; flex-direction:column; gap:2px; padding:7px 4px; border-bottom:1px solid color-mix(in srgb, var(--b3-border-color) 70%, transparent); cursor:pointer; }
.pz-graph-row:hover { background:var(--b3-theme-surface); }
.pz-graph-row-title { font-size:11px; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.pz-graph-row-meta { display:flex; justify-content:space-between; gap:8px; font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-row-meta span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pz-graph-row-meta em, .pz-graph-origin-meta em { font-style:normal; flex:0 0 auto; }
.pz-graph-scale { position:absolute; right:12px; bottom:12px; display:flex; align-items:center; gap:6px; padding:4px 8px; border-radius:6px; background:color-mix(in srgb, var(--b3-theme-background) 88%, transparent); font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-scale-bar { width:120px; height:8px; border-radius:4px; }
.pz-graph-scale em { font-style:normal; margin-left:2px; }
/* Year range slider: the track is the coloured gradient, masks dim what falls outside the range. */
.pz-graph-scale-track { position:relative; width:120px; height:14px; display:flex; align-items:center; touch-action:none; }
.pz-graph-scale-track .pz-graph-scale-bar { position:absolute; left:0; right:0; top:50%; transform:translateY(-50%); }
.pz-graph-scale-mask { position:absolute; top:50%; height:8px; transform:translateY(-50%); background:color-mix(in srgb, var(--b3-theme-background) 72%, transparent); pointer-events:none; }
.pz-graph-scale-mask[data-role="scale-mask-left"] { left:0; border-radius:4px 0 0 4px; }
.pz-graph-scale-mask[data-role="scale-mask-right"] { right:0; border-radius:0 4px 4px 0; }
.pz-graph-scale-handle { position:absolute; top:50%; width:11px; height:14px; margin-left:-5.5px; transform:translateY(-50%); padding:0; border:1px solid var(--b3-theme-primary); border-radius:3px; background:var(--b3-theme-background); cursor:ew-resize; z-index:2; box-shadow:0 1px 3px rgba(0,0,0,.2); }
.pz-graph-scale-handle::after { content:""; position:absolute; top:3px; bottom:3px; left:50%; width:1px; transform:translateX(-50%); background:var(--b3-theme-primary); opacity:.5; }
.pz-graph-scale-handle:hover, .pz-graph-scale-handle.is-active { background:var(--b3-theme-primary); }
.pz-graph-scale-handle:hover::after, .pz-graph-scale-handle.is-active::after { background:var(--b3-theme-background); opacity:.9; }
.pz-graph-detail-stat { margin:4px 0 6px; font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-detail-stat a { color:var(--b3-theme-primary); word-break:break-all; }
.pz-graph-menu { position:fixed; z-index:2147483000; min-width:180px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 10px 30px rgba(0,0,0,.18); }
.pz-graph-menu button { display:block; width:100%; text-align:left; padding:6px 10px; border:0; border-radius:5px; background:transparent; font-size:12px; color:var(--b3-theme-on-background); cursor:pointer; }
.pz-graph-menu button:hover:not(:disabled) { background:var(--b3-theme-surface); }
.pz-graph-menu button:disabled { opacity:.4; cursor:default; }
.pz-graph-menu-sep { height:1px; margin:4px 6px; background:var(--b3-border-color); }
.pz-graph-menu-item { position:relative; }
.pz-graph-menu-item > button { display:flex; justify-content:space-between; align-items:center; width:100%; }
.pz-graph-submenu { display:none; position:absolute; left:100%; top:-5px; min-width:170px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 10px 30px rgba(0,0,0,.18); z-index:2; }
.pz-graph-menu-item:hover > .pz-graph-submenu, .pz-graph-menu-item:focus-within > .pz-graph-submenu { display:block; }
.pz-graph-actions { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
.pz-graph-tab { border:0; background:transparent; padding:4px 10px; border-radius:6px; font-size:12px; color:var(--b3-theme-primary); cursor:pointer; }
.pz-graph-tab.is-active { background:var(--b3-theme-primary); color:#fff; }
.pz-graph-tool { border:0; background:transparent; padding:4px 6px; border-radius:6px; font-size:12px; color:var(--b3-theme-on-background); cursor:pointer; }
.pz-graph-tool:hover { background:var(--b3-theme-surface); }
.pz-graph-filters { display:flex; flex-wrap:wrap; align-items:center; gap:14px; padding:10px; border:1px solid var(--b3-border-color); border-radius:8px; margin:8px 0; font-size:11px; background:var(--b3-theme-surface); }
.pz-graph-filters input[type=number] { width:72px; }
.pz-graph-filter-actions { display:flex; align-items:center; gap:8px; margin-left:auto; }
.pz-graph-detail-head { display:flex; align-items:flex-start; gap:8px; }
.pz-graph-detail-head .pz-graph-detail-title { flex:1; }
.pz-graph-dots { border:0; background:transparent; cursor:pointer; font-size:18px; line-height:1; color:var(--b3-theme-on-surface-variant); padding:0 4px; }
.pz-graph-detail-stat-row { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:6px 0; }
.pz-graph-save { border:0; background:transparent; cursor:pointer; font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-openin { display:flex; flex-wrap:nowrap; gap:8px; align-items:baseline; margin:8px 0; font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-graph-openin-label { flex:0 0 auto; white-space:nowrap; }
.pz-graph-openin-links { flex:1 1 auto; min-width:0; display:flex; flex-wrap:nowrap; gap:8px; overflow-x:auto; overflow-y:hidden; white-space:nowrap; scrollbar-width:none; }
.pz-graph-openin-links::-webkit-scrollbar { height:0; }
.pz-graph-openin a { flex:0 0 auto; color:var(--b3-theme-primary); text-decoration:none; }
.pz-graph-detail-actions { display:flex; gap:16px; align-items:center; margin:10px 0; }
.pz-graph-linkbtn { border:0; background:transparent; cursor:pointer; font-size:12px; color:var(--b3-theme-primary); padding:0; }
.pz-graph-listview { position:absolute; inset:0; overflow:auto; background:var(--b3-theme-background); z-index:2; padding:8px 12px; }
.pz-graph-table { width:100%; border-collapse:collapse; font-size:11px; }
.pz-graph-table th, .pz-graph-table td { text-align:left; padding:6px 8px; border-bottom:1px solid var(--b3-border-color); vertical-align:top; }
.pz-graph-table tr { cursor:pointer; }
.pz-graph-table tr:hover, .pz-graph-table tr.is-active { background:var(--b3-theme-surface); }
.pz-graph-canvas.is-list .pz-graph-zoom, .pz-graph-canvas.is-list .pz-graph-scale { display:none; }
.pz-graph-node.is-filtered { opacity:.12; }
.pz-graph-node.is-origin circle { stroke:var(--b3-theme-primary); stroke-width:2; }
.pz-graph-overlay { position:fixed; inset:0; z-index:2147482000; display:flex; align-items:center; justify-content:center; padding:24px; background:rgba(0,0,0,.32); }
.pz-graph-window { position:fixed; width:min(1200px, calc(100vw - 48px)); height:min(760px, calc(100vh - 48px)); background:var(--b3-theme-background); border-radius:12px; border:1px solid var(--b3-border-color); box-shadow:0 20px 60px rgba(0,0,0,.3); display:flex; flex-direction:column; overflow:hidden; min-width:640px; min-height:420px; max-width:calc(100vw - 16px); max-height:calc(100vh - 16px); }
.pz-graph-resize { position:absolute; z-index:6; }
.pz-graph-resize[data-resize="n"] { top:-3px; left:10px; right:10px; height:7px; cursor:ns-resize; }
.pz-graph-resize[data-resize="s"] { bottom:-3px; left:10px; right:10px; height:7px; cursor:ns-resize; }
.pz-graph-resize[data-resize="e"] { right:-3px; top:10px; bottom:10px; width:7px; cursor:ew-resize; }
.pz-graph-resize[data-resize="w"] { left:-3px; top:10px; bottom:10px; width:7px; cursor:ew-resize; }
.pz-graph-resize[data-resize="ne"] { right:-3px; top:-3px; width:14px; height:14px; cursor:nesw-resize; }
.pz-graph-resize[data-resize="nw"] { left:-3px; top:-3px; width:14px; height:14px; cursor:nwse-resize; }
.pz-graph-resize[data-resize="se"] { right:-3px; bottom:-3px; width:14px; height:14px; cursor:nwse-resize; }
.pz-graph-resize[data-resize="sw"] { left:-3px; bottom:-3px; width:14px; height:14px; cursor:nesw-resize; }
.pz-graph-window.is-compact { width:min(460px, calc(100vw - 32px)); height:auto; min-width:0; min-height:0; resize:none; }
/* Opening state is just the seed card: no canvas grid, legend, resize handles or column dividers. */
.pz-graph-window.is-compact .pz-graph-body { min-height:0; padding:0 16px 16px; }
.pz-graph-window.is-compact .pz-graph-canvas { background:none; border:0; margin:0; min-height:0; cursor:default; }
.pz-graph-window.is-compact .pz-graph-resize,
.pz-graph-window.is-compact .pz-graph-split,
.pz-graph-window.is-compact .pz-graph-scale,
.pz-graph-window.is-compact .pz-graph-tip { display:none; }
.pz-graph-title { font-size:13px; font-weight:600; white-space:nowrap; }
.pz-graph-close { flex:0 0 auto; border:0; background:transparent; font-size:20px; line-height:1; cursor:pointer; color:var(--b3-theme-on-surface-variant); padding:0 4px; }
.pz-graph-header { flex:0 0 auto; display:flex; align-items:center; gap:12px; padding:10px 14px; border-bottom:1px solid var(--b3-border-color); cursor:move; touch-action:none; user-select:none; }
.pz-graph-header.is-moving { cursor:grabbing; }
.pz-graph-header button, .pz-graph-header input, .pz-graph-header select, .pz-graph-header [data-act] { cursor:pointer; }
.pz-graph-body { flex:1 1 auto; min-height:0; display:flex; min-width:0; padding:10px; gap:0; }
.pz-graph-left { flex:0 0 var(--pz-graph-left-w, 300px); min-width:0; min-height:0; display:flex; flex-direction:column; gap:8px; padding:10px; border:1px solid var(--b3-border-color); border-radius:10px; overflow:hidden; }
.pz-graph-canvas { border:1px solid var(--b3-border-color); border-radius:10px; }
.pz-graph-detail { flex:0 0 var(--pz-graph-detail-w, 300px); min-width:0; }
/* Draggable dividers between the three columns. The hit area is wider than the visible line. */
.pz-graph-split { flex:0 0 10px; position:relative; cursor:col-resize; touch-action:none; align-self:stretch; }
.pz-graph-split::before { content:""; position:absolute; top:0; bottom:0; left:50%; width:2px; transform:translateX(-50%); background:transparent; border-radius:1px; transition:background .12s; }
.pz-graph-split:hover::before, .pz-graph-split.is-active::before { background:var(--b3-theme-primary); }
.pz-graph-split:focus-visible { outline:none; }
.pz-graph-split:focus-visible::before { background:var(--b3-theme-primary); }
.pz-graph-canvas { margin:0; }
.pz-graph-detail { border:1px solid var(--b3-border-color); border-radius:10px; display:flex; flex-direction:column; }
/* The panel itself scrolls; the abstract grows instead of showing its own scrollbar. */
.pz-graph-detail > .pz-graph-abstract { flex:1 1 auto; min-height:0; overflow:visible; }
.pz-graph-detail > .pz-graph-detail-actions { flex:0 0 auto; margin-top:auto; padding-top:8px; border-top:1px solid var(--b3-border-color); }
.pz-graph-collect { margin-left:auto; }
/* Semantic Scholar enrichment: one-line tldr plus an open-access PDF link. */
.pz-graph-enrich { margin:6px 0; display:flex; flex-direction:column; gap:4px; }
.pz-graph-tldr { font-size:10px; line-height:1.5; color:var(--b3-theme-on-surface-variant); }
.pz-graph-tldr b { color:var(--b3-theme-primary); font-weight:600; margin-right:4px; }
.pz-graph-pdf { align-self:flex-start; font-size:11px; color:var(--b3-theme-primary); text-decoration:none; }
.pz-graph-pdf:hover { text-decoration:underline; }
/* Selection translation popover for the detail panel. */
.pz-graph-translate-pop { position:fixed; z-index:2147483000; max-width:320px; max-height:200px; overflow:auto; padding:8px 10px; border-radius:8px; border:1px solid var(--b3-border-color); background:var(--b3-theme-background); box-shadow:0 8px 24px rgba(0,0,0,.18); font-size:12px; line-height:1.5; color:var(--b3-theme-on-background); }
.pz-graph-translate-pop-close { position:absolute; top:2px; right:4px; padding:0 4px; border:0; background:transparent; cursor:pointer; font-size:14px; line-height:1; color:var(--b3-theme-on-surface-variant); }
.pz-graph-translate-pop-close:hover { color:var(--b3-theme-on-background); }
.pz-graph-translate-pop-body { padding-right:14px; white-space:pre-wrap; }
.pz-graph-window.is-compact .pz-graph-left, .pz-graph-window.is-compact .pz-graph-detail { display:none; }
.pz-graph-window.is-compact .pz-graph-header { border-bottom:0; }
.pz-graph-window.is-compact .pz-graph-start-overlay { position:relative; inset:auto; padding:0; }
.pz-graph-overlay [hidden] { display:none !important; }
.pz-graph-window.is-list .pz-graph-left, .pz-graph-window.is-list .pz-graph-detail { display:none; }
.pz-graph-listview-head { display:flex; align-items:center; gap:10px; padding:4px 8px 10px; border-bottom:1px solid var(--b3-border-color); margin-bottom:2px; }
.pz-graph-listview-title { flex:1; font-size:13px; font-weight:600; }
.pz-graph-listview-btn { border:0; background:transparent; cursor:pointer; font-size:12px; color:var(--b3-theme-primary); }
.pz-graph-table th { cursor:pointer; user-select:none; white-space:nowrap; color:var(--b3-theme-on-surface-variant); font-weight:600; }
.pz-graph-table th:first-child, .pz-graph-table td.pz-graph-table-title { width:38%; }
.pz-graph-table td.pz-graph-table-authors { width:26%; color:var(--b3-theme-on-surface-variant); }
.pz-graph-table td.pz-graph-table-num { width:7%; text-align:right; white-space:nowrap; }
.pz-graph-window.is-compact .pz-graph-actions, .pz-graph-window.is-compact .pz-graph-filters, .pz-graph-window.is-compact .pz-graph-zoom { display:none; }
.pz-graph-filters { flex:0 0 auto; margin:8px 12px 0; }
.pz-gallery-toolbar { display:flex; align-items:center; gap:8px; padding:4px 0 8px; flex-wrap:wrap; }
.pz-gallery-tabs { display:flex; gap:2px; background:var(--b3-theme-surface); border-radius:6px; padding:2px; }
.pz-gallery-tabs button { border:0; background:transparent; padding:4px 10px; border-radius:4px; cursor:pointer; font-size:12px; color:var(--b3-theme-on-surface-variant); }
.pz-gallery-tabs button.is-active { background:var(--b3-theme-background); color:var(--b3-theme-primary); box-shadow:0 1px 2px rgba(0,0,0,.08); }
.pz-gallery-status { display:flex; gap:4px; align-items:center; flex-wrap:wrap; }
.pz-gallery-status-btn { flex:0 0 auto; white-space:nowrap; border:1px solid var(--b3-border-color); background:transparent; border-radius:999px; padding:2px 10px; font-size:11px; cursor:pointer; color:var(--b3-theme-on-surface-variant); }
.pz-gallery-status-btn.is-active { border-color:var(--b3-theme-primary); color:var(--b3-theme-primary); }
.pz-gallery-color { flex:0 0 auto; width:22px; height:22px; border:1px solid var(--b3-border-color); border-radius:50%; padding:0; cursor:pointer; background:var(--pz-dot,#ccc); white-space:nowrap; }
.pz-gallery-color.is-all { width:auto; padding:0 10px; border-radius:999px; background:transparent; color:var(--b3-theme-on-surface-variant); font-size:11px; }
.pz-gallery-color.is-all.is-active { border-color:var(--b3-theme-primary); color:var(--b3-theme-primary); box-shadow:none; }
.pz-gallery-color.is-active { box-shadow:0 0 0 2px var(--b3-theme-primary); }
.pz-gallery-grid { height:calc(62vh - 52px); overflow:auto; padding:2px; }
.pz-gallery-columns { position:relative; display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:14px; align-items:start; height:auto; overflow:visible; }
.pz-gallery-group { --pz-accent:#f472b6; min-width:0; border:1px solid var(--b3-border-color); border-top:3px solid var(--pz-accent); border-radius:8px; padding:10px; background:color-mix(in srgb,var(--pz-accent) 3%,var(--b3-theme-background)); }
.pz-gallery-group.is-c2 { --pz-accent:#60a5fa; }
.pz-gallery-group.is-c3 { --pz-accent:#34d399; }
.pz-gallery-group.is-c4 { --pz-accent:#fb923c; }
.pz-gallery-group.is-c5 { --pz-accent:#818cf8; }
.pz-gallery-group.is-c6 { --pz-accent:#22d3ee; }
.pz-gallery-group.is-c7 { --pz-accent:#c084fc; }
.pz-gallery-group-head { display:flex; align-items:center; justify-content:space-between; gap:8px; position:sticky; top:-1px; z-index:2; margin:0 0 8px; padding:4px 2px 6px; border-radius:4px; font-size:12px; font-weight:600; color:var(--pz-accent); background:color-mix(in srgb,var(--pz-accent) 3%,var(--b3-theme-background)); }
.pz-gallery-group-head em { font-style:normal; font-weight:400; font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-gallery-group-cards { display:flex; flex-direction:column; gap:10px; }
/* Reading analytics (F3): summary cards, a bar sparkline and horizontal distribution rows. */
.pz-stats-summary { display:grid; grid-template-columns:repeat(4, 1fr); gap:8px; margin-bottom:14px; }
.pz-stats-card { display:flex; flex-direction:column; gap:2px; padding:10px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-surface); }
.pz-stats-card-value { font-size:16px; font-weight:600; color:var(--b3-theme-primary); }
.pz-stats-card-value small { font-size:11px; font-weight:400; color:var(--b3-theme-on-surface-variant); }
.pz-stats-card-label { font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-stats-section { margin-bottom:16px; }
.pz-stats-section-title { font-size:12px; font-weight:600; margin-bottom:6px; }
.pz-chart-svg { width:100%; height:96px; display:block; }
.pz-chart-svg rect { fill:var(--b3-theme-primary); opacity:.75; }
.pz-chart-svg rect:hover { opacity:1; }
.pz-chart-axis { display:flex; justify-content:space-between; font-size:10px; color:var(--b3-theme-on-surface-variant); margin-top:2px; }
.pz-chart-rows { display:flex; flex-direction:column; gap:4px; }
.pz-chart-row { display:grid; grid-template-columns:minmax(80px, 38%) 1fr auto; align-items:center; gap:8px; font-size:11px; }
.pz-chart-row-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--b3-theme-on-surface-variant); }
.pz-chart-row-bar { height:8px; border-radius:4px; background:var(--b3-theme-surface); overflow:hidden; }
.pz-chart-row-bar i { display:block; height:100%; background:var(--b3-theme-primary); opacity:.7; border-radius:4px; }
.pz-chart-row-count { font-variant-numeric:tabular-nums; color:var(--b3-theme-on-surface-variant); }
.pz-chart-empty, .pz-chart-loading { padding:12px; font-size:11px; color:var(--b3-theme-on-surface-variant); text-align:center; }
.pz-gallery-card { border:1px solid var(--b3-border-color); border-radius:8px; overflow:hidden; background:var(--b3-theme-background); cursor:pointer; transition:border-color .15s ease, box-shadow .15s ease, transform .15s ease; display:flex; flex-direction:column; }
.pz-gallery-window { display:flex; flex-direction:column; gap:10px; }
.pz-gallery-card:focus-visible { outline:2px solid var(--b3-theme-primary); outline-offset:2px; }
.pz-gallery-card.is-selected { border-color:var(--b3-theme-primary); box-shadow:0 0 0 2px color-mix(in srgb,var(--b3-theme-primary) 35%,transparent); }
.pz-gallery-card.is-horizontal { flex-direction:row; align-items:stretch; }
.pz-gallery-card.is-horizontal .pz-gallery-cover { width:140px; flex:0 0 140px; height:auto; min-height:132px; }
.pz-gallery-menu { position:fixed; z-index:2147483000; min-width:190px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 10px 30px rgba(0,0,0,.18); }
.pz-gallery-menu button { display:block; width:100%; text-align:left; padding:6px 10px; border:0; border-radius:5px; background:transparent; font-size:12px; color:var(--b3-theme-on-background); cursor:pointer; }
.pz-gallery-menu button:hover:not(:disabled) { background:var(--b3-theme-surface); }
.pz-gallery-menu button:disabled { opacity:.4; cursor:default; }
.pz-gallery-menu-sep { height:1px; margin:4px 6px; background:var(--b3-border-color); }
.pz-gallery-menu-item { position:relative; }
.pz-gallery-menu-item > button { display:flex; justify-content:space-between; align-items:center; width:100%; }
.pz-gallery-submenu { display:none; position:absolute; left:100%; top:-5px; min-width:170px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 10px 30px rgba(0,0,0,.18); z-index:2; }
.pz-gallery-menu-item:hover > .pz-gallery-submenu, .pz-gallery-menu-item:focus-within > .pz-gallery-submenu { display:block; }
.pz-gallery-crop-preview { height:260px; overflow:hidden; border-radius:8px; border:1px solid var(--b3-border-color); background:#fff; }
.pz-gallery-crop-preview img { width:100%; height:100%; object-fit:cover; object-position:center 0; display:block; }
.pz-gallery-card:hover { border-color:var(--b3-theme-primary); box-shadow:0 6px 18px rgba(0,0,0,.08); transform:translateY(-1px); }
.pz-gallery-cover { position:relative; height:132px; background:var(--b3-theme-surface); display:flex; align-items:center; justify-content:center; overflow:hidden; }
.pz-gallery-cover.has-cover { height:132px; aspect-ratio:auto; background:#fff; }
.pz-gallery-cover.is-loading { background:linear-gradient(100deg, var(--b3-theme-surface) 30%, color-mix(in srgb, var(--b3-theme-surface) 55%, var(--b3-theme-background)) 50%, var(--b3-theme-surface) 70%); background-size:200% 100%; animation:pz-gallery-shimmer 1.1s linear infinite; }
.pz-gallery-cover.is-loading .pz-gallery-cover-fallback { display:none; }
@keyframes pz-gallery-shimmer { from { background-position:200% 0; } to { background-position:-200% 0; } }
.pz-gallery-cover.is-empty { background:var(--b3-theme-surface); }
.pz-gallery-cover img { width:100%; height:100%; object-fit:cover; object-position:top center; display:block; }
.pz-gallery-cover-fallback { color:var(--b3-theme-on-surface-variant); font-size:10px; letter-spacing:1px; }
.pz-gallery-info { padding:8px 10px 10px; display:flex; flex-direction:column; gap:4px; min-width:0; }
.pz-gallery-title { font-size:12px; line-height:1.4; font-weight:600; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.pz-gallery-kind { margin-right:4px; }
.pz-gallery-line { font-size:10px; color:var(--b3-theme-on-surface-variant); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pz-gallery-tags { display:flex; flex-wrap:wrap; align-items:center; gap:4px; }
.pz-gallery-tagicon { font-style:normal; font-size:10px; opacity:.55; margin-right:1px; }
.pz-gallery-tags span { font-size:10px; padding:1px 7px; border-radius:999px; border:0; background:color-mix(in srgb,#60a5fa 14%,transparent); color:#2563eb; max-width:130px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pz-gallery-tags span:nth-child(3n+2) { background:color-mix(in srgb,#34d399 16%,transparent); color:#047857; }
.pz-gallery-tags span:nth-child(3n) { background:color-mix(in srgb,#fb923c 16%,transparent); color:#b45309; }
.pz-gallery-tags span.is-more { background:var(--b3-theme-surface); color:var(--b3-theme-on-surface-variant); }
.pz-gallery-remark { font-size:10px; color:var(--b3-theme-on-surface-variant); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.pz-gallery-note-grid, .pz-gallery-ann-grid { display:grid; gap:10px; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); }
.pz-gallery-card.is-annotation { padding:10px; gap:6px; position:relative; flex-direction:column; }
.pz-gallery-ann-bar { position:absolute; left:0; top:0; bottom:0; width:3px; }
.pz-gallery-ann-text { font-size:11px; line-height:1.5; display:-webkit-box; -webkit-line-clamp:6; -webkit-box-orient:vertical; overflow:hidden; }
.pz-gallery-ann-trans { font-size:10px; color:var(--b3-theme-on-surface-variant); border-top:1px dashed var(--b3-border-color); padding-top:4px; }
.pz-gallery-card.is-note { padding:12px; gap:8px; flex-direction:row; align-items:flex-start; }
.pz-gallery-note-icon { font-size:16px; }
.pz-gallery-field-list { display:grid; grid-template-columns:repeat(2,1fr); gap:4px 12px; font-size:11px; }
.pz-gallery-more { border:1px dashed var(--b3-border-color); background:transparent; border-radius:6px; padding:6px; font-size:11px; color:var(--b3-theme-on-surface-variant); cursor:pointer; }
.pz-gallery-more:hover { border-color:var(--b3-theme-primary); color:var(--b3-theme-primary); }
.pz-pin-badge { display:inline-block; flex:0 0 auto; margin-right:4px; font-size:10px; vertical-align:1px; }
.pz-dock-context-menu { position:fixed; z-index:1000030; min-width:180px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 8px 24px rgba(0,0,0,.24); }
.pz-dock-context-menu button { display:block; width:100%; padding:6px 9px; border:0; border-radius:5px; background:transparent; color:var(--b3-theme-on-surface); text-align:left; font-size:12px; cursor:pointer; }
.pz-dock-context-menu button:hover:not(:disabled) { background:var(--b3-theme-surface-lighter); }
.pz-dock-context-menu button:disabled { opacity:.4; cursor:default; }
.pz-dock-context-menu button.is-danger { color:var(--b3-theme-error, #d9534f); }
.pz-dock-context-entry { position:relative; }
.pz-dock-context-menu button.has-submenu::after { content:"›"; float:right; margin-left:18px; }
/* The submenu is portalled to <body> (position:fixed) so it can never be clipped by the parent
   menu and always paints above it; JS sets left/top from the parent row's rect. */
.pz-dock-context-submenu { display:none; position:fixed; z-index:1000040; min-width:200px; max-height:70vh; overflow-y:auto; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 8px 24px rgba(0,0,0,.24); }
.pz-dock-context-submenu button { display:block; width:100%; padding:6px 9px; border:0; border-radius:5px; background:transparent; color:var(--b3-theme-on-surface); text-align:left; font-size:12px; cursor:pointer; }
.pz-dock-context-submenu button:hover:not(:disabled) { background:var(--b3-theme-surface-lighter); }
.pz-dock-context-submenu button:disabled { opacity:.4; cursor:default; }
/* Text-selection AI menu (A-1): small popup anchored at the cursor. */
.pz-selection-ai-menu { position:fixed; z-index:1000060; min-width:170px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 8px 24px rgba(0,0,0,.24); display:flex; flex-direction:column; gap:2px; }
.pz-selection-ai-menu button { display:flex; align-items:center; gap:7px; width:100%; padding:6px 9px; border:0; border-radius:5px; background:transparent; color:var(--b3-theme-on-surface); text-align:left; font-size:12px; cursor:pointer; }
.pz-selection-ai-menu button:hover { background:var(--b3-theme-surface-lighter); }
.pz-selection-ai-icon { font-size:13px; line-height:1; opacity:.85; }
.pz-current-badge { flex:0 0 auto; margin-left:auto; border-radius:8px; padding:1px 5px; background:var(--b3-theme-primary); color:var(--b3-theme-on-primary); font-size:9px; font-weight:500; }
.pz-zotero-list .pz-list-item .pz-item-title { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.pz-dock-empty { display:flex; flex-direction:column; align-items:center; gap:7px; margin:auto 8px; padding:24px 12px; text-align:center; color:var(--b3-theme-on-surface-variant); }
.pz-dock-empty strong { color:var(--b3-theme-on-background); font-size:13px; }
.pz-dock-empty span { font-size:11px; line-height:1.5; }
.pz-dock .pz-section-title { font-size: 12px; font-weight: 600; margin-top: 6px; color: var(--b3-theme-on-surface-variant); }
.pz-empty-reader { padding: 40px; text-align: center; color: var(--b3-theme-on-surface-variant); }

.pz-search-wrap { position: relative; display: flex; align-items: center; min-width:80px; flex:1 1 140px; }
.pz-search-input { width:100%; min-width:80px; max-width:140px; border: 1px solid var(--b3-border-color); background: var(--b3-theme-surface); color: var(--b3-theme-on-surface); border-radius: 6px; padding: 3px 6px; font-size: 13px; }
.pz-search-count { position: absolute; right: 6px; font-size: 11px; color: var(--b3-theme-on-surface-variant); pointer-events: none; }
.pz-toolbar button.is-active { background: var(--b3-theme-primary); color: #fff; border-color: transparent; }
.pz-links { position: absolute; inset: 0; z-index: 5; pointer-events: none; }
.pz-link-box { position: absolute; padding: 0; margin: 0; border: 0; background: rgba(0, 120, 255, 0.06); pointer-events: auto; cursor: pointer; border-radius: 2px; }
.pz-link-box:hover { background: rgba(0, 120, 255, 0.22); outline: 1px solid rgba(0, 120, 255, 0.55); }
.pz-search-layer { position: absolute; inset: 0; z-index: 4; pointer-events: none; }
.pz-search-hit { position: absolute; background: rgba(255, 214, 0, 0.45); border-radius: 2px; pointer-events: none; }
.pz-search-hit.is-active { background: rgba(255, 140, 0, 0.7); box-shadow: 0 0 0 1px rgba(255, 100, 0, 0.8); }
.pz-side-tabs { display: flex; gap: 3px; margin-bottom: 8px; flex-wrap: wrap; }
.pz-side-tabs button { font-size: 12px; padding: 2px 6px; border: 1px solid var(--b3-border-color); border-radius: 5px; background: var(--b3-theme-background); cursor: pointer; }
.pz-side-tabs button.is-active { background: var(--b3-theme-primary); color: #fff; border-color: transparent; }
.pz-outline-item, .pz-search-item { display: block; width: 100%; text-align: left; border: 0; background: transparent; padding: 4px 6px; border-radius: 4px; cursor: pointer; font-size: 12px; line-height: 1.4; color: var(--b3-theme-on-background); }
.pz-outline-item:hover, .pz-search-item:hover { background: var(--b3-theme-surface-lighter); }
.pz-search-item.is-active { background: var(--b3-theme-primary); color: #fff; }
.pz-outline-page, .pz-search-page { float: right; font-size: 10px; color: var(--b3-theme-on-surface-variant); }
.pz-search-item.is-active .pz-search-page { color: #fff; }
.pz-backlink-card { border: 1px solid var(--b3-border-color); border-radius: 8px; padding: 8px; margin-bottom: 8px; background: var(--b3-theme-background); }
.pz-backlink-text { font-size: 12px; line-height: 1.45; margin-bottom: 5px; }
.pz-note-link { font-size: 11px; padding: 2px 6px; }
.pz-preview { position: fixed; z-index: 999999; display: none; width: 300px; max-width: 40vw; background: var(--b3-theme-surface); border: 1px solid var(--b3-border-color); border-radius: 8px; box-shadow: 0 8px 30px rgba(0,0,0,.28); padding: 8px; pointer-events: none; }
.pz-preview-title { font-size: 12px; font-weight: 600; margin-bottom: 5px; color: var(--b3-theme-on-surface); }
.pz-preview-text { font-size: 12px; line-height: 1.55; color: var(--b3-theme-on-background); max-height: 160px; overflow: hidden; }
.pz-preview-meta { font-size: 11px; color: var(--b3-theme-on-surface-variant); margin-top: 5px; }
.pz-preview-loading { font-size: 12px; color: var(--b3-theme-on-surface-variant); padding: 20px 0; text-align: center; }
.pz-preview-page { display: block; width: 100%; height: auto; margin-top: 4px; border-radius: 3px; }
.pz-preview-url { font-size: 11px; word-break: break-all; color: var(--b3-theme-on-surface-variant); }
.pz-pages.pz-shot-mode, .pz-pages.pz-rect-mode { cursor: crosshair; }
.pz-pages.pz-shot-mode *, .pz-pages.pz-rect-mode * { cursor: crosshair !important; }
body.pz-shot-cursor, body.pz-shot-cursor *,
body.pz-rect-cursor, body.pz-rect-cursor * { cursor: crosshair !important; }
.pz-rect-btn { border-style: dashed !important; min-width: 30px; }
.pz-formatbar { display: flex; align-items: center; flex-wrap:nowrap; min-width:0; gap: 4px; }
.pz-page-placeholder { display:flex; align-items:center; justify-content:center; background:#fff; color:#777; }
.pz-page-loading { font-size:12px; opacity:.72; }
@container (max-width: 760px) {
  .pz-topbar { gap:3px; padding-inline:6px; }
  .pz-format-state { display:none; }
  .pz-format-trigger { max-width:36px; }
  .pz-bottombar { gap:3px; }
  .pz-bottombar button { padding-inline:6px; }
}
@container (max-width: 560px) {
  .pz-bottombar .pz-search-wrap, .pz-bottombar .pz-sep { display:none; }
  .pz-bottombar button { padding-inline:5px; }
  .pz-page-input { width:38px; }
}
.pz-tool-icon, .pz-format-trigger { height:28px; display:inline-flex; align-items:center; justify-content:center; gap:4px; padding:3px 6px !important; }
.pz-tool-icon { width:30px; }
.pz-tool-icon svg, .pz-format-trigger svg { width:17px; height:17px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.pz-format-trigger { max-width:128px; }
.pz-format-state { max-width:82px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:11px; color:var(--b3-theme-on-surface-variant); }
.pz-format-caret { font-size:11px; line-height:1; color:var(--b3-theme-on-surface-variant); }
.pz-format-trigger:hover .pz-format-state, .pz-format-trigger:hover .pz-format-caret { color:inherit; }
.pz-format-color { width: 19px; height: 19px; border-radius: 50%; border: 2px solid rgba(0,0,0,.25) !important; background: var(--pz-color) !important; cursor: pointer; padding: 0 !important; }
.pz-format-color.is-none { background: transparent !important; }
.pz-format-color.is-none::after { content: ""; display: block; width: 15px; border-top: 2px solid #888; transform: rotate(-45deg); }
.pz-format-color.is-active { border-color: transparent !important; box-shadow: 0 0 0 2px var(--b3-theme-background); transform: scale(1.15); }
.pz-chevron { min-width: 28px; padding: 2px 4px !important; }
.pz-edit-format { min-width: 28px; padding: 2px 5px !important; }
.pz-format-menu { position: fixed; z-index: 1000000; min-width: 190px; padding: 5px; border: 1px solid var(--b3-border-color); border-radius: 7px; background: var(--b3-theme-surface); box-shadow: 0 8px 26px rgba(0,0,0,.28); }
.pz-format-menu button { display: grid; grid-template-columns: 20px 1fr; width: 100%; border: 0; border-radius: 5px; padding: 6px 8px; text-align: left; color: var(--b3-theme-on-surface); background: transparent; cursor: pointer; }
.pz-format-menu button:hover { background: var(--b3-theme-surface-lighter); }
.pz-format-menu button.is-active { color: var(--b3-theme-primary); }
.pz-selection-menu, .pz-selection-submenu { position:fixed; z-index:1000001; min-width:190px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-surface); box-shadow:0 8px 28px rgba(0,0,0,.25); }
.pz-selection-submenu { display:none; position:absolute; left:calc(100% - 3px); top:-5px; }
.pz-selection-row { position:relative; display:grid; grid-template-columns:18px 1fr; align-items:center; gap:5px; min-height:28px; padding:1px 8px; border-radius:5px; color:var(--b3-theme-on-surface); white-space:nowrap; cursor:default; box-sizing:border-box; }
.pz-selection-row:not(.is-heading):hover { background:var(--b3-list-hover); }
.pz-selection-row.has-submenu::after { content:"›"; position:absolute; right:8px; color:var(--b3-theme-on-surface-variant); }
.pz-selection-row.has-submenu:hover > .pz-selection-submenu { display:block; }
.pz-selection-menu.is-leftward .pz-selection-submenu { left:auto; right:calc(100% - 3px); }
.pz-selection-row.is-current::before { content:"✓"; position:absolute; right:25px; color:var(--b3-theme-on-surface); }
.pz-selection-row.is-leaf.is-current::before { right:8px; }
.pz-selection-row.is-heading { opacity:.55; border-bottom:1px solid var(--b3-border-color); margin-bottom:3px; }
.pz-selection-row.is-action { cursor:pointer; }
.pz-selection-dot { width:12px; height:12px; border-radius:50%; background:var(--pz-menu-color); box-shadow:inset 0 0 0 1px rgba(0,0,0,.08); }
.pz-selection-dot[style*="transparent"] { background:transparent; border:1px solid var(--b3-border-color); }
.pz-selection-icon { width:12px; }
.pz-selection-separator { height:1px; background:var(--b3-border-color); margin:4px 2px; }
.pz-shot-mode .pz-text-layer, .pz-shot-mode .pz-links, .pz-shot-mode .pz-overlay { pointer-events: none; }
.pz-shot-box { position: absolute; z-index: 20; border: 2px dashed var(--pz-selection-color, #ffd000); background: transparent; pointer-events: none; }
.pz-screenshot-region { position: absolute; pointer-events: auto; cursor: pointer; mix-blend-mode: multiply; border: 0; }
.pz-screenshot-region.is-locating { animation: pz-region-locate .7s ease-in-out 2; }
@keyframes pz-region-locate { 50% { opacity: .35; } }

.pz-citation-dialog { display: flex; flex-direction: column; gap: 8px; max-height: 62vh; }
.pz-citation-search-row { flex: 0 0 auto; }
.pz-citation-results { flex: 1 1 auto; min-height: 120px; max-height: 260px; overflow: auto; border: 1px solid var(--b3-border-color); border-radius: 6px; padding: 4px; }
.pz-pdf-action-menu { position:fixed; z-index:1000030; min-width:250px; padding:5px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 8px 24px rgba(0,0,0,.24); }
.pz-pdf-action-menu button { display:block; width:100%; padding:7px 10px; border:0; border-radius:5px; background:transparent; color:var(--b3-theme-on-surface); text-align:left; font-size:12px; cursor:pointer; }
.pz-pdf-action-menu button:hover { background:var(--b3-theme-surface-lighter); }
.pz-pdf-action-separator { height:1px; margin:5px 4px; background:var(--b3-border-color); }
.pz-template-preview { max-height: 28vh; overflow:auto; margin-top:8px; padding:8px; border:1px dashed var(--b3-border-color); border-radius:6px; background:var(--b3-theme-background); }
.pz-template-preview-content { font-size:12px; line-height:1.5; }
.pz-template-preview-content table { border-collapse:collapse; width:100%; }
.pz-template-preview-content td { border:1px solid var(--b3-border-color); padding:4px; }
.pz-matrix-dialog { max-height: 70vh; overflow: hidden; }
.pz-matrix-toolbar { display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:6px; }
.pz-matrix-toolbar .b3-select, .pz-matrix-toolbar .b3-text-field { width:auto; height:30px; }
.pz-matrix-scroll { max-height:60vh; overflow:auto; border:1px solid var(--b3-border-color); border-radius:6px; }
.pz-matrix-table { border-collapse:separate; border-spacing:0; font-size:11px; min-width:100%; }
.pz-matrix-table th { position:sticky; top:0; z-index:1; background:var(--b3-theme-surface); border-bottom:1px solid var(--b3-border-color); border-right:1px solid var(--b3-border-color); padding:5px 6px; text-align:left; white-space:nowrap; }
.pz-matrix-table td { border-bottom:1px solid var(--b3-border-color); border-right:1px solid var(--b3-border-color); padding:3px 5px; vertical-align:top; min-width:80px; }
.pz-matrix-table tr:nth-child(even) td { background:var(--b3-theme-surface-lighter); }
.pz-matrix-index { width:36px; text-align:center !important; color:var(--b3-theme-on-surface-variant); }
.pz-matrix-readonly { min-height:24px; max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pz-matrix-cell { width:100%; min-width:80px; box-sizing:border-box; font-size:11px; }
textarea.pz-matrix-cell { min-width:180px; resize:vertical; }
.pz-matrix-delete { border:0; background:transparent; color:var(--b3-theme-error, #d9534f); cursor:pointer; font-size:15px; }
.pz-matrix-row-fields { display:grid; grid-template-columns:1fr 1fr; gap:8px; max-height:55vh; overflow:auto; }
.pz-matrix-row-field { display:flex; flex-direction:column; gap:3px; font-size:12px; }
.pz-matrix-row-field:has(textarea) { grid-column:1 / -1; }
.pz-matrix-detail { border:1px solid var(--b3-border-color); background:var(--b3-theme-background); color:var(--b3-theme-on-surface); border-radius:4px; cursor:pointer; font-size:10px; padding:1px 4px; white-space:nowrap; }
.pz-matrix-group-row td { background:var(--b3-theme-surface) !important; font-weight:600; color:var(--b3-theme-on-surface); position:sticky; left:0; }
.pz-matrix-note { border:1px solid var(--b3-border-color); background:var(--b3-theme-background); color:var(--b3-theme-on-surface); border-radius:4px; cursor:pointer; font-size:10px; padding:1px 4px; white-space:nowrap; }
.pz-matrix-dialog { max-height:76vh; overflow:hidden; }
.pz-matrix-top { display:flex; flex-direction:column; gap:6px; margin-bottom:6px; }
.pz-matrix-tabs { display:flex; gap:4px; border-bottom:1px solid var(--b3-border-color); padding-bottom:5px; }
.pz-matrix-tabs button { border:0; background:transparent; color:var(--b3-theme-on-surface-variant); padding:5px 12px; border-radius:5px; cursor:pointer; font-size:13px; }
.pz-matrix-tabs button.is-active { background:var(--b3-theme-primary); color:#fff; }
.pz-matrix-projectbar { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.pz-matrix-filterbar { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.pz-matrix-projectbar .b3-select, .pz-matrix-filterbar .b3-select, .pz-matrix-projectbar .b3-text-field, .pz-matrix-filterbar .b3-text-field { width:auto; height:30px; }
.pz-matrix-pane { height:62vh; min-height:300px; }
.pz-matrix-pane[hidden] { display:none; }
.pz-matrix-scroll { height:100%; overflow:auto; border:1px solid var(--b3-border-color); border-radius:6px; }
.pz-matrix-kanban-toolbar, .pz-matrix-canvas-toolbar { display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:6px; }
.pz-matrix-kanban { height:calc(62vh - 40px); min-height:260px; overflow:auto; border:1px solid var(--b3-border-color); border-radius:8px; padding:10px; background:var(--b3-theme-surface-lighter); }
.pz-kanban-board { display:flex; gap:10px; align-items:flex-start; min-height:100%; }
.pz-kanban-column { flex:0 0 250px; max-height:100%; display:flex; flex-direction:column; gap:7px; padding:8px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-surface); }
.pz-kanban-column-head { font-size:12px; font-weight:600; display:flex; justify-content:space-between; gap:6px; color:var(--b3-theme-on-surface); }
.pz-kanban-column-head span { color:var(--b3-theme-on-surface-variant); font-weight:400; }
.pz-kanban-cards { display:flex; flex-direction:column; gap:6px; min-height:40px; }
.pz-kanban-card { padding:8px; border:1px solid var(--b3-border-color); border-radius:6px; background:var(--b3-theme-background); cursor:grab; }
.pz-kanban-card.is-dragging { opacity:.45; }
.pz-kanban-card-title { font-size:12px; font-weight:600; line-height:1.4; }
.pz-kanban-card-sub { margin-top:3px; font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-kanban-card-tags { display:flex; gap:3px; flex-wrap:wrap; margin-top:5px; }
.pz-kanban-card-tags span { font-size:9px; padding:1px 4px; border-radius:3px; background:var(--b3-theme-surface-lighter); color:var(--b3-theme-on-surface-variant); }
.pz-matrix-canvas { position:relative; height:calc(62vh - 40px); min-height:260px; overflow:hidden; border:1px solid var(--b3-border-color); border-radius:8px; background-color:var(--b3-theme-surface); background-image:radial-gradient(var(--b3-border-color) 1px, transparent 1px); background-size:22px 22px; touch-action:none; }
.pz-matrix-marquee { position:fixed; z-index:99999; border:1px solid var(--b3-theme-primary); background:color-mix(in srgb, var(--b3-theme-primary) 12%, transparent); pointer-events:none; }
.pz-matrix-canvas-toolbar button.is-active { background:var(--b3-theme-primary); color:#fff; border-color:var(--b3-theme-primary); }
.pz-matrix-canvas-world { position:absolute; left:0; top:0; width:4000px; height:4000px; transform-origin:0 0; }
.pz-matrix-canvas-edges { position:absolute; left:0; top:0; pointer-events:auto; overflow:visible; }
.pz-matrix-canvas-edges g[data-edge-id] { pointer-events:all; }
.pz-matrix-canvas-nodes { position:absolute; inset:0; }
.pz-matrix-canvas-node { position:absolute; box-sizing:border-box; padding:8px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); color:var(--b3-theme-on-surface); box-shadow:0 3px 10px rgba(0,0,0,.08); cursor:grab; overflow:hidden; }
.pz-matrix-canvas-node.is-row { border-left:3px solid #4f63d2; }
.pz-matrix-canvas-node.is-pdf { border-left:3px solid #d9534f; }
.pz-matrix-canvas-node.is-note { border-left:3px solid #3fbf7f; }
.pz-matrix-canvas-node.is-tag { border-radius:16px; background:var(--b3-theme-surface-lighter); }
.pz-matrix-canvas-node.is-text { border-style:dashed; }
.pz-matrix-canvas-node.is-group { z-index:2; pointer-events:none; border:2px dashed #8b9dc3; background:color-mix(in srgb, var(--b3-theme-primary) 6%, transparent); }
.pz-matrix-canvas-node.is-group .pz-canvas-node-head { pointer-events:auto; }
.pz-matrix-canvas-node:not(.is-group) { z-index:1; }
.pz-matrix-canvas-node.is-filtered { opacity:.35; filter:grayscale(1); }
.pz-matrix-canvas-node.is-selected { outline:2px solid var(--b3-theme-primary); }
.pz-canvas-node-head { display:flex; gap:6px; justify-content:space-between; font-size:12px; font-weight:600; line-height:1.35; }
.pz-canvas-node-head button { border:0; background:transparent; color:var(--b3-theme-primary); cursor:pointer; font-size:12px; }
.pz-canvas-node-sub { margin-top:4px; font-size:10px; color:var(--b3-theme-on-surface-variant); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pz-canvas-node-tag { margin-top:4px; font-size:10px; color:var(--b3-theme-on-surface-variant); }
.pz-canvas-node-image { display:block; width:100%; height:calc(100% - 28px); margin-top:4px; object-fit:cover; border-radius:4px; }
.pz-canvas-node-thumb { display:block; width:100%; height:calc(100% - 28px); margin-top:4px; object-fit:cover; border-radius:4px; }
.pz-matrix-minimap { position:absolute; right:12px; bottom:12px; z-index:5; width:160px; height:108px; border:1px solid var(--b3-border-color); border-radius:6px; background:color-mix(in srgb, var(--b3-theme-background) 88%, transparent); box-shadow:0 3px 14px rgba(0,0,0,.14); overflow:hidden; cursor:pointer; }
.pz-minimap-node { position:absolute; min-width:2px; min-height:2px; border-radius:1px; background:#8b9dc3; opacity:.8; }
.pz-minimap-node.is-row { background:#4f63d2; }
.pz-minimap-node.is-pdf { background:#d9534f; }
.pz-minimap-node.is-note { background:#3fbf7f; }
.pz-minimap-view { position:absolute; border:1px solid var(--b3-theme-primary); background:color-mix(in srgb, var(--b3-theme-primary) 10%, transparent); pointer-events:none; }
.pz-matrix-column-manager { display:flex; flex-direction:column; gap:6px; max-height:55vh; overflow:auto; }
.pz-matrix-column-row { display:grid; grid-template-columns:1.4fr 100px 1.2fr 80px 70px; gap:6px; align-items:center; padding:5px; border-bottom:1px solid var(--b3-border-color); }
.pz-matrix-column-row .b3-text-field, .pz-matrix-column-row .b3-select { width:100%; height:28px; }
.pz-matrix-filter-list { display:flex; flex-direction:column; gap:6px; max-height:50vh; overflow:auto; }
.pz-matrix-filter-row { display:grid; grid-template-columns:1.2fr 100px 1fr 60px; gap:6px; align-items:center; padding:5px; border-bottom:1px solid var(--b3-border-color); }
.pz-matrix-filter-row .b3-select, .pz-matrix-filter-row .b3-text-field { width:100%; height:28px; }
.pz-matrix-schema-suggest { display:flex; flex-direction:column; gap:6px; max-height:55vh; overflow:auto; }
.pz-matrix-schema-row { display:grid; grid-template-columns:24px 1.4fr 80px 20px 120px; gap:6px; align-items:center; padding:6px; border-bottom:1px solid var(--b3-border-color); }
.pz-matrix-schema-row .b3-select { height:28px; }
.pz-matrix-edge-list { display:flex; flex-direction:column; gap:5px; max-height:55vh; overflow:auto; }
.pz-matrix-edge-row { display:grid; grid-template-columns:1.2fr 2fr 60px 60px; gap:6px; align-items:center; padding:6px; border-bottom:1px solid var(--b3-border-color); }
.pz-matrix-edge-label { font-weight:600; }
.pz-matrix-color-row { display:flex; gap:8px; flex-wrap:wrap; }
.pz-matrix-color-swatch { width:48px; height:36px; border:1px solid var(--b3-border-color); border-radius:6px; color:#fff; cursor:pointer; font-size:12px; }
.pz-matrix-color-swatch[data-color=""] { color:var(--b3-theme-on-surface); }
.pz-matrix-node-menu { position:fixed; z-index:100000; min-width:150px; padding:4px; border:1px solid var(--b3-border-color); border-radius:8px; background:var(--b3-theme-background); box-shadow:0 8px 26px rgba(0,0,0,.18); }
.pz-matrix-node-menu button { display:block; width:100%; border:0; border-radius:5px; padding:6px 9px; text-align:left; background:transparent; color:var(--b3-theme-on-background); cursor:pointer; font-size:12px; }
.pz-matrix-node-menu button:hover { background:var(--b3-theme-surface-lighter); }
.pz-matrix-node-menu button.is-danger { color:var(--b3-theme-error, #d9534f); }
.pz-ocr-history { max-height: 60vh; overflow: auto; }
.pz-ocr-history-item { display:flex; gap:10px; justify-content:space-between; padding:8px; border-bottom:1px solid var(--b3-border-color); }
.pz-ocr-history-main { min-width:0; flex:1; }
.pz-ocr-history-title { font-size:12px; font-weight:600; }
.pz-ocr-history-preview { margin-top:3px; font-size:11px; color:var(--b3-theme-on-surface-variant); white-space:pre-wrap; word-break:break-word; max-height:60px; overflow:hidden; }
.pz-ocr-history-actions { display:flex; flex-wrap:wrap; gap:4px; align-content:flex-start; flex:0 0 190px; }
.pz-ocr-history-actions button { font-size:11px; padding:2px 6px; border:1px solid var(--b3-border-color); border-radius:4px; background:var(--b3-theme-background); color:var(--b3-theme-on-surface); cursor:pointer; }
.pz-ocr-history-actions button.is-danger { color:var(--b3-theme-error, #d9534f); }
.pz-ocr-preview-head { display:flex; gap:10px; margin-bottom:8px; font-size:12px; color:var(--b3-theme-on-surface-variant); }
.pz-style-picker-list { margin-top: 8px; max-height: 58vh; overflow: auto; border-top: 1px solid var(--b3-border-color); }
.pz-style-picker-hint { padding: 8px 6px 4px; font-size: 11px; }
.pz-style-option { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 7px 6px; border: 0; border-bottom: 1px solid var(--b3-border-color); background: transparent; color: var(--b3-theme-on-surface); text-align: left; cursor: pointer; }
.pz-style-option:hover, .pz-style-option.is-current { background: var(--b3-theme-surface-lighter); }
.pz-style-option > span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pz-style-option strong { font-size: 12px; }
.pz-style-option small { font-size: 10px; color: var(--b3-theme-on-surface-variant); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pz-style-option b { color: var(--b3-theme-primary); }
.pz-citation-result { display: flex; gap: 8px; align-items: flex-start; padding: 5px 7px; border-radius: 4px; cursor: pointer; }
.pz-citation-result:hover { background: var(--b3-theme-surface-lighter); }
.pz-citation-result-main { display: flex; flex-direction: column; gap: 2px; line-height: 1.35; }
.pz-citation-result-main small { color: var(--b3-theme-on-surface-variant); font-size: 11px; }
.pz-citation-form { display: flex; flex-direction: column; gap: 8px; }
.pz-citation-selected { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-height: 28px; }
.pz-citation-selected-title { font-size: 12px; color: var(--b3-theme-on-surface-variant); width: 100%; }
.pz-citation-chip { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: var(--b3-theme-surface-lighter); border-radius: 10px; padding: 2px 8px; font-size: 11px; }
/* OCR engine cards (settings) */
.pz-engine-card { border: 1px solid var(--b3-border-color); border-radius: 10px; padding: 10px; margin-bottom: 10px; background: var(--b3-theme-surface); }
.pz-engine-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pz-engine-toggle { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.pz-engine-status { margin-left: auto; font-size: 11px; padding: 1px 8px; border-radius: 10px; background: var(--b3-theme-surface-lighter); color: var(--b3-theme-on-surface-variant); white-space: nowrap; }
.pz-engine-status[data-tone="ok"] { background: rgba(53,120,246,.12); color: var(--b3-theme-primary); }
.pz-engine-status[data-tone="warn"] { background: rgba(230,150,0,.14); color: #b87300; }
.pz-engine-status[data-tone="error"] { background: rgba(220,60,60,.14); color: #c33; }
.pz-ocr-advanced { margin-top: 8px; }
/* Texo-style OCR result dialog */
.pz-texo-dialog { display: flex; flex-direction: column; gap: 10px; }
.pz-texo-head { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 12px; align-items: center; padding-bottom: 2px; }
.pz-texo-head-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pz-texo-head-right { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pz-texo-engine { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 10px; background: rgba(53,120,246,.12); color: var(--b3-theme-primary); white-space: nowrap; }
.pz-texo-meta { font-size: 11px; color: var(--b3-theme-on-surface-variant); }
.pz-texo-meta[data-tone="warn"] { color: #b87300; }
.pz-texo-auto-format { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--b3-theme-on-surface-variant); white-space: nowrap; cursor: pointer; }
.pz-texo-auto-format input { margin: 0; }
.pz-texo-tabs { display: flex; align-items: center; gap: 2px; background: var(--b3-theme-surface-lighter); border-radius: 8px; padding: 2px; }
.pz-texo-tab { border: none; background: none; padding: 3px 10px; border-radius: 6px; font-size: 12px; color: var(--b3-theme-on-surface-variant); cursor: pointer; white-space: nowrap; }
.pz-texo-tab.is-active { background: var(--b3-theme-background); color: var(--b3-theme-on-background); font-weight: 600; box-shadow: 0 0 0 1px var(--b3-border-color); }
.pz-texo-toggle { display: flex; align-items: center; gap: 2px; border: 1px solid var(--b3-border-color); border-radius: 8px; padding: 2px; }
.pz-texo-toggle button { border: none; background: none; padding: 2px 8px; border-radius: 6px; font-size: 11px; color: var(--b3-theme-on-surface-variant); cursor: pointer; white-space: nowrap; }
.pz-texo-toggle button.is-active { background: var(--b3-theme-primary); color: #fff; }
.pz-texo-body { display: flex; gap: 12px; align-items: flex-start; }
.pz-texo-left { flex: 0 0 280px; min-width: 0; }
.pz-texo-image { position: relative; min-height: 160px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); cursor: pointer; overflow: hidden; }
.pz-texo-image.is-dragover { border-color: var(--b3-theme-primary); box-shadow: 0 0 0 2px rgba(53,120,246,.16); }
.pz-texo-image img { max-width: 100%; max-height: 200px; display: block; }
.pz-texo-busy { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.35); color: #fff; font-size: 12px; }
.pz-texo-image-actions { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.pz-texo-image-hint { margin-top: 4px; font-size: 11px; color: var(--b3-theme-on-surface-variant); line-height: 1.5; }
.pz-texo-samples { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.pz-texo-samples-label { font-size: 11px; color: var(--b3-theme-on-surface-variant); }
.pz-texo-right { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; min-height: 0; }
.pz-texo-pane-title { font-size: 11px; line-height: 1.2; color: var(--b3-theme-on-surface-variant); white-space: nowrap; }
.pz-texo-pane-title-row { display: flex; align-items: center; gap: 8px; min-height: 18px; margin: 2px 0 1px; }
.pz-texo-pane { position: relative; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); overflow: hidden; height: 150px; box-sizing: border-box; }
.pz-texo-right [data-pane="source"] { height: 120px; }
.pz-texo-right [data-pane="render"] { height: 150px; }

.pz-texo-dialog [hidden] { display: none !important; }
.pz-texo-pane[hidden] { display: none !important; }
.pz-texo-render { position: relative; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 10px 16px; overflow: auto; }
.pz-texo-render .katex { font-size: 1.15em; }
.pz-texo-mathfield { font-size: 1.1em; width: 100%; height: 100%; min-height: 60px; border: none; background: transparent; }
.pz-texo-placeholder { font-size: 12px; color: var(--b3-theme-on-surface-variant); }
.pz-texo-error { color: #c33; font-size: 12px; white-space: pre-wrap; }
.pz-texo-editor { display: block; width: 100%; height: 100%; min-height: 0; margin: 0; padding: 10px; border: none !important; border-radius: 8px; background: transparent; box-shadow: none !important; box-sizing: border-box; font-family: var(--b3-font-family-code, monospace); font-size: 12px; line-height: 1.6; resize: none; overflow: auto; }
.pz-texo-status { min-height: 15px; font-size: 11px; color: var(--b3-theme-on-surface-variant); }
.pz-texo-status[data-tone="warn"] { color: #b87300; }
.pz-texo-status[data-tone="error"] { color: #c33; }
.pz-texo-small { font-size: 11px; padding: 2px 8px; }
/* Single action row: copy group / clear / auto-copy / insert format / note actions */
.pz-texo-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; border-top: 1px solid var(--b3-border-color); padding-top: 8px; }
.pz-texo-auto { display: flex; align-items: center; gap: 4px; font-size: 11px; white-space: nowrap; }
.pz-texo-insert-format { display: flex; align-items: center; gap: 4px; font-size: 11px; white-space: nowrap; }
.pz-texo-select { width: auto !important; flex: 0 0 auto; font-size: 11px; padding: 2px 6px; min-width: 84px; }
.pz-texo-copy-format { min-width: 104px; }
.pz-texo-insert-format .pz-texo-select { min-width: 112px; }
.pz-texo-sep { width: 1px; align-self: stretch; min-height: 16px; background: var(--b3-border-color); }

.pz-formula-format-menu { position: fixed; z-index: 9999; display: flex; flex-direction: column; gap: 2px; min-width: 148px; padding: 4px; border: 1px solid var(--b3-border-color); border-radius: 8px; background: var(--b3-theme-background); box-shadow: 0 6px 20px rgba(0,0,0,.18); }
.pz-formula-format-menu button { border: 0; background: none; text-align: left; padding: 6px 10px; border-radius: 6px; font-size: 12px; color: var(--b3-theme-on-background); cursor: pointer; white-space: nowrap; }
.pz-formula-format-menu button:hover { background: var(--b3-theme-surface-lighter); }
`;
