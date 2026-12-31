/** Only the conscious party saw the knot. Norma receives the sketch at home otherwise. */
export function reefWitnesses(party: readonly {id: string; hp: number}[]) {
  const witnesses = party.filter(member => member.hp > 0).map(member => member.id);
  return {onSite: witnesses.includes("norma"), knownBy: [...new Set(["kael", ...witnesses, "norma"])]};
}
