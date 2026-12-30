export async function lookup(gatewayUrl, query) {
  const response = await fetch(new URL("/search/supplier", gatewayUrl), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query), signal: AbortSignal.timeout(35000),
  });
  const data = await response.json();
  if (!response.ok || !["serpapi","live"].includes(data.mode) || !Array.isArray(data.offers)) {
    throw new Error(response.status===400 ? "Check the destination and travel dates." : "Live results are temporarily unavailable. Try again or check with the provider.");
  }
  return data;
}
