export function quantityUnitLabel(unit?: string | null): string {
  const labels: Record<string, string> = {
    piece: "kipande",
    pair: "jozi",
    dozen: "dazeni",
    kg: "kg",
    gram: "g",
    litre: "L",
    bag: "mfuko",
    crate: "kreti",
    bunch: "fungu",
    seedling: "mche",
    tree: "mti",
    ton: "tani",
  };
  return unit ? labels[unit] ?? unit : "";
}
