export function readTravelers(id) {
  try {
    const list = JSON.parse(localStorage.getItem("travel.travelers." + id));
    return Array.isArray(list) ? list.filter(t => typeof t?.name === "string" && typeof t.email === "string") : [];
  } catch { return []; }
}