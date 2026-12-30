// Things staff should look at before giving out a prize. None of them block a score.
export function flagsFor(result, idleSeconds) {
  const flags = [];
  // Real players scatter: in scripts/simulate.js even superhuman ones stay above both lines.
  if (result.landed >= 20 && (result.aim < 45 || result.spread < 42)) flags.push("robotic timing");
  if (idleSeconds > 120) flags.push("long pauses");
  if (result.score > 5000) flags.push("unusually high");
  return flags.join(", ");
}
