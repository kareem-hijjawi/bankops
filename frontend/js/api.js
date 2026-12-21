// Thin client for the BankOps FastAPI backend.
// nginx forwards /api/* to the backend, so no CORS setup is needed.
const BASE = "/api";

export class ApiError extends Error {
  // status 0 means no answer arrived, so the outcome is unknown.
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(BASE + path, { ...options, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    throw new ApiError("The banking service didn't respond.", 0);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof body?.detail === "string" ? body.detail : "The banking service is unavailable right now.";
    throw new ApiError(detail, response.status);
  }
  if (body === null) throw new ApiError("The banking service sent an unreadable answer.", 0);
  return body;
}

const send = (path, data) =>
  request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: data && JSON.stringify(data),
  });

export const getHealth = () => request("/health");
export const getAccount = (id) => request(`/accounts/${id}`);
export const getTransactions = (id) => request(`/accounts/${id}/transactions`);
export const initializeAccount = () => send("/accounts/initialize");
// kind is "deposit" or "withdraw"
export const moveMoney = (id, kind, amount) => send(`/accounts/${id}/${kind}`, { amount });
