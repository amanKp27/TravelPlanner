import {z} from "zod";
const view=z.enum(["Days","Flights","Stays","Budget","Map","Weather","Review"]);
export function presentation(raw,day,old,same) {
  const parsed=view.safeParse(raw?.view);
  return {
    ...(day && {day}),
    view:day?"Days":parsed.success?parsed.data:"Days",
    ...(same && old?.choice?.complete && {previousTotal:old.choice.total})
  };
}

// Only a stored offer from the authenticated, revision-checked plan can be selected.
export function selectStay(old,id) {
  return old?.research?.hotels?.find(h=>h.id===id);
}
