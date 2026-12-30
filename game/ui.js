// Small helpers shared by the game and staff pages.
export const $ = id => document.getElementById(id);
export const show = (id, on) => { $(id).hidden = !on; };
export const number = n => Number(n).toLocaleString("en");
export const PLACES = { 1: "1st", 2: "2nd", 3: "3rd" };
export const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
export const day = iso => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Addis_Ababa" }).format(new Date(iso) - 1);

// Builds an element. Text always goes in as text, so a nickname can never become markup.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node ? node[k] = v : node.setAttribute(k, v);
  node.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

// Calls the server. Throws an error with `status` set, or status 0 when it can't be reached.
export async function api(path, method = "GET", body, timeout = 9000) {
  let res, data;
  try {
    res = await fetch("/api/" + path, { method, signal: AbortSignal.timeout(timeout), headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) });
    data = await res.json();
  } catch { throw Object.assign(new Error("Couldn't reach Snow Bar. Check your connection."), { status: 0 }); }
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: res.status });
  return data;
}
export const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private browsing: just don't remember */ } }
};
