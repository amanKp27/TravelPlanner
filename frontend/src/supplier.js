export async function lookup(gatewayUrl, query) {
  const response = await fetch(new URL("/search/supplier", gatewayUrl), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query), signal: AbortSignal.timeout(35000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not retrieve supplier offers.");
  return data;
}
