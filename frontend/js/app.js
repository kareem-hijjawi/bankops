import * as api from "./api.js";
import { renderChart } from "./chart.js";

const $ = (id) => document.getElementById(id);
const PAGE_SIZE = 10;
const CHART_POINTS = 30;
const DEMO_ACCOUNT_ID = 1; // the account /accounts/initialize creates

const state = { id: DEMO_ACCOUNT_ID, account: null, rows: [], visible: PAGE_SIZE, busy: false };
let loadToken = 0;

/* ---------- Money ---------- */

// JOD uses three decimals (fils); other currencies follow their own rule.
function decimals() {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: state.account.currency })
      .resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}
const round = (value) => Number(value.toFixed(decimals()));
const number = (value) =>
  value.toLocaleString("en", { minimumFractionDigits: decimals(), maximumFractionDigits: decimals() });
const money = (value) => `${number(value)} ${state.account.currency}`;

/* ---------- Loading ---------- */

function setState(name) {
  document.body.dataset.state = name;
}

// The API returns only amounts, so work backwards from the current balance
// to find the balance after each transaction. Result is newest first.
function withBalances(balance, transactions) {
  let running = balance;
  return [...transactions]
    .sort((a, b) => b.id - a.id)
    .map((t) => {
      const change = t.transaction_type === "deposit" ? t.amount : -t.amount;
      const row = { id: t.id, type: t.transaction_type, change, after: round(running) };
      running -= change;
      return row;
    });
}

async function load(id, { quiet = false } = {}) {
  const token = ++loadToken;
  if (!quiet) setState("loading");
  try {
    const [account, transactions] = await Promise.all([api.getAccount(id), api.getTransactions(id)]);
    if (token !== loadToken) return;
    state.account = account;
    state.rows = withBalances(account.balance, transactions);
    setState("ready");
    render();
  } catch (error) {
    if (token !== loadToken) return;
    if (error.status === 404) showMissing(id);
    else {
      $("error-text").textContent = `${error.message} Check that the backend is running, then try again.`;
      setState("error");
    }
  }
}

function showMissing(id) {
  const demo = id === DEMO_ACCOUNT_ID;
  $("missing-title").textContent = demo ? "No account yet" : `Account ${id} doesn't exist`;
  $("missing-text").textContent = demo
    ? "Create the sample account to start. It opens with 2,500.000 JOD."
    : "Check the number and try again, or go back to account 1.";
  $("missing-action").textContent = demo ? "Create sample account" : "Open account 1";
  setState("missing");
}

function openAccount(id) {
  state.id = id;
  state.visible = PAGE_SIZE;
  $("account-id").value = id;
  $("filter").value = "all";
  $("amount").value = "";
  $("amount-error").textContent = "";
  notice("");
  const url = new URL(location);
  url.searchParams.set("account", id);
  history.replaceState(null, "", url);
  return load(id);
}

async function checkHealth() {
  const badge = $("health");
  let up = true;
  try {
    await api.getHealth();
  } catch {
    up = false;
  }
  const label = up ? "Service online" : "Service offline";
  badge.dataset.status = up ? "up" : "down";
  if (badge.textContent !== label) badge.textContent = label;
}

/* ---------- Rendering ---------- */

function render() {
  const { account, rows } = state;
  const sum = (sign) => Math.abs(rows.filter((r) => r.change * sign > 0).reduce((total, r) => total + r.change, 0));

  $("customer").textContent = account.customer;
  $("account-meta").textContent = `Account ${account.id}`;
  $("balance").textContent = number(account.balance);
  $("currency").textContent = account.currency;
  $("total-in").textContent = money(sum(1));
  $("total-out").textContent = money(sum(-1));
  $("amount-currency").textContent = account.currency;
  $("amount").placeholder = number(0);

  const recent = rows.slice(0, CHART_POINTS).reverse();
  const points = recent.map((r) => ({
    balance: r.after,
    value: money(r.after),
    title: `${typeName(r)} ${signed(r.change)}, no. ${r.id}`,
  }));
  if (recent.length) {
    const start = round(recent[0].after - recent[0].change);
    points.unshift({ balance: start, value: money(start), title: rows.length > CHART_POINTS ? "Earlier" : "Opening" });
  }
  $("chart-caption").textContent = rows.length > CHART_POINTS
    ? `Balance over the last ${CHART_POINTS} transactions`
    : "Balance after each transaction";
  renderChart($("chart"), points);

  renderRows();
  renderPreview();
}

const typeName = (row) => (row.type === "deposit" ? "Deposit" : "Withdrawal");
const signed = (change) => `${change < 0 ? "−" : "+"}${number(Math.abs(change))}`;
const filteredRows = () => state.rows.filter((r) => $("filter").value === "all" || r.type === $("filter").value);

function renderRows() {
  const rows = filteredRows();
  $("rows").replaceChildren(
    ...rows.slice(0, state.visible).map((row) => {
      const tr = document.createElement("tr");
      const type = tr.insertCell();
      type.className = row.type === "deposit" ? "deposit" : "withdrawal";
      const wrap = document.createElement("span");
      wrap.className = "type";
      // Fixed markup only; API values are always set as text.
      wrap.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${
        row.type === "deposit" ? "M9 2v13M4 10l5 5 5-5" : "M9 16V3M4 8l5-5 5 5"
      }"/></svg>`;
      wrap.append(typeName(row));
      type.append(wrap);
      for (const text of [row.id, signed(row.change), number(row.after)]) tr.insertCell().textContent = text;
      return tr;
    }),
  );
  $("more").hidden = rows.length <= state.visible;
  $("export").disabled = rows.length === 0;
  $("empty").hidden = rows.length > 0;
  $("empty").textContent = state.rows.length
    ? "No transactions of this type."
    : "No transactions yet. Make a deposit to get started.";
}

/* ---------- Deposit and withdraw ---------- */

const kind = () => document.querySelector("input[name=kind]:checked").value;

function readAmount() {
  const text = $("amount").value.trim().replaceAll(",", "");
  const places = decimals();
  if (!text) return { error: "Enter an amount." };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return { error: "Use numbers only, for example 125.500." };
  if ((text.split(".")[1] ?? "").length > places) return { error: `Use at most ${places} decimal places.` };
  const value = Number(text);
  if (value <= 0) return { error: "Enter an amount above zero." };
  if (value > 1e9) return { error: "That amount is too large." };
  if (kind() === "withdraw" && value > round(state.account.balance)) {
    return { error: `You can withdraw up to ${money(state.account.balance)}.` };
  }
  return { value };
}

function renderPreview() {
  const { value = 0 } = readAmount();
  $("preview-value").textContent = money(state.account.balance + (kind() === "deposit" ? value : -value));
  $("submit").textContent = kind() === "deposit" ? "Deposit" : "Withdraw";
}

function notice(text, type = "ok") {
  $("notice").dataset.kind = type;
  $("notice").textContent = text;
}

function setBusy(busy) {
  state.busy = busy;
  $("submit").disabled = busy;
  $("amount").readOnly = busy;
  for (const control of document.querySelectorAll("#quick button, input[name=kind], #account-form :is(input, button)")) {
    control.disabled = busy;
  }
}

async function submitMove(event) {
  event.preventDefault();
  if (state.busy) return;
  const { value, error } = readAmount();
  $("amount-error").textContent = error ?? "";
  notice("");
  if (error) return $("amount").focus();

  const action = kind();
  setBusy(true);
  try {
    await api.moveMoney(state.id, action, value);
    $("amount").value = "";
    notice(`${money(value)} ${action === "deposit" ? "deposited" : "withdrawn"}.`);
  } catch (failure) {
    // Without a clear answer the transaction may still have been saved.
    const unknown = failure.status === 0 || failure.status >= 500;
    notice(
      unknown
        ? "We couldn't confirm this transaction. Check the list before you try again."
        : `${failure.message}. Nothing was changed.`,
      "bad",
    );
  }
  await load(state.id, { quiet: true });
  setBusy(false);
}

/* ---------- Export ---------- */

function exportCsv() {
  const lines = filteredRows().map((r) =>
    [r.id, r.type, r.change.toFixed(decimals()), r.after.toFixed(decimals()), state.account.currency].join(","),
  );
  const csv = ["id,type,change,balance_after,currency", ...lines].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = `bankops-account-${state.id}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------- Events ---------- */

$("account-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const id = Number($("account-id").value);
  // PostgreSQL integer ids stop at 2147483647; the field allows nine digits.
  if (Number.isInteger(id) && id > 0) openAccount(id);
  else $("account-id").value = state.id;
});

$("missing-action").addEventListener("click", async () => {
  if (state.id !== DEMO_ACCOUNT_ID) return openAccount(DEMO_ACCOUNT_ID);
  $("missing-action").disabled = true;
  try {
    await api.initializeAccount();
    await load(state.id);
  } catch (error) {
    $("missing-text").textContent = `${error.message} Try again.`;
  }
  $("missing-action").disabled = false;
});

$("retry").addEventListener("click", () => {
  checkHealth();
  load(state.id);
});
$("move-form").addEventListener("submit", submitMove);
$("move-form").addEventListener("input", () => {
  $("amount-error").textContent = "";
  notice("");
  renderPreview();
});
$("quick").addEventListener("click", (event) => {
  if (!event.target.value) return;
  $("amount").value = event.target.value;
  $("amount").dispatchEvent(new Event("input", { bubbles: true }));
});
$("filter").addEventListener("change", () => {
  state.visible = PAGE_SIZE;
  renderRows();
});
$("more").addEventListener("click", () => {
  state.visible += PAGE_SIZE;
  renderRows();
});
$("export").addEventListener("click", exportCsv);

const requested = new URLSearchParams(location.search).get("account");
openAccount(/^[1-9]\d{0,8}$/.test(requested) ? Number(requested) : DEMO_ACCOUNT_ID);
checkHealth();
setInterval(checkHealth, 30000);
