"use strict";

const $ = (id) => document.getElementById(id);

let current = null;

async function send(message) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return null;
  try {
    return await browser.tabs.sendMessage(tab.id, message);
  } catch {
    return null;
  }
}

// The tail of a descendant path identifies the element; the ancestors are noise.
function shorten(sel) {
  const parts = sel.split(" > ");
  return parts.length > 3 ? `… > ${parts.slice(-3).join(" > ")}` : sel;
}

function ruleRow(sel, index) {
  const li = document.createElement("li");

  const idx = document.createElement("span");
  idx.className = "idx";
  idx.textContent = index + 1;

  const label = document.createElement("span");
  label.className = "sel";
  label.textContent = shorten(sel);
  label.title = sel;

  const del = document.createElement("button");
  del.className = "del";
  del.textContent = "×";
  del.title = "Restore this element";
  del.addEventListener("click", async () =>
    render(await send({ type: "remove", selector: sel }))
  );

  li.append(idx, label, del);
  return li;
}

function renderUnavailable() {
  $("host").textContent = "Unavailable here";
  $("count").textContent = "";
  $("list").textContent = "";
  $("hint").textContent = "This page doesn't allow extensions to run.";
  for (const id of ["toggle", "pick", "clear"]) $(id).disabled = true;
}

function render(status) {
  current = status;
  if (!status) return renderUnavailable();

  const { host, enabled, selectors } = status;
  const n = selectors.length;

  $("host").textContent = host;
  $("host").title = host;
  $("toggle").setAttribute("aria-checked", String(enabled));
  $("clear").disabled = n === 0;
  document.body.classList.toggle("off", !enabled);

  $("count").textContent = n
    ? `${n} element${n === 1 ? "" : "s"} ${enabled ? "hidden" : "restored"}`
    : "No elements hidden";
  $("hint").hidden = n > 0;

  $("list").replaceChildren(...selectors.map(ruleRow));
}

$("toggle").addEventListener("click", async () => {
  if (!current) return;
  render(await send({ type: "toggle", enabled: !current.enabled }));
});

$("pick").addEventListener("click", async () => {
  await send({ type: "pick" });
  window.close();
});

$("clear").addEventListener("click", async () => {
  if (!current || !current.selectors.length) return;
  render(await send({ type: "clear" }));
});

send({ type: "status" }).then(render);
