import {setTimeout as delay} from "node:timers/promises";

// A duration is not a booking date. Keep the original request in the
// conversation and collect actual dates before invoking the inventory tool.
export function clarifyDates(message) {
  const duration = message.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)[\s-]*(days?|nights?)\b/i);
  if (!duration || /\b\d{1,4}[./-]\d{1,2}(?:[./-]\d{1,4})?\b|\b(?:today|tomorrow|next|this weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(message)) return null;
  const count = Number(duration[1]) || ["zero","one","two","three","four","five","six","seven","eight","nine","ten"].indexOf(duration[1].toLowerCase());
  const nights = count - (duration[2].toLowerCase().startsWith("day") ? 1 : 0);
  if (nights < 1) return null;
  const reply = "When would you like to travel? Choose your arrival date and I’ll suggest a return date for your trip. You can adjust it before I check demo availability.";
  return {reply, needsDates:true, nights, messages:[{role:"user",content:message},{role:"assistant",content:reply}]};
}

export function failureKind(error) {
  const status = Number(error?.status ?? error?.response?.status ?? error?.code);
  if (status === 429 || /quota|resource.exhausted|rate limit/i.test(error?.message)) return "limit";
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return "timeout";
  if (error?.name === "GraphRecursionError") return "tool_limit";
  if ([500,502,503,504].includes(status) ||
      /high demand|temporarily unavailable|overloaded|empty reply|fetch failed/i.test(error?.message)) return "temporary";
  return "unavailable";
}

// Inventory lookup is read-only from the planner's perspective. Checkout is
// handled separately and must never be retried as part of a chat turn.
export async function demoTurn(invoke, signal) {
  try {
    return await invoke(signal);
  } catch (error) {
    if (signal.aborted || failureKind(error) !== "temporary") throw error;
    await delay(500, undefined, {signal});
    return invoke(signal);
  }
}
