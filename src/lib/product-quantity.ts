export function quantityUnitLabel(unit?: string | null): string {
  const labels: Record<string, string> = {
    piece: "kipande",
    pair: "jozi",
    dozen: "dazeni",
    kg: "kg",
    gram: "g",
    litre: "L",
    bag: "mfuko",
    sack: "gunia",
    crate: "kreti",
    bunch: "fungu",
    bundle: "mafungu",
    seedling: "mche",
    tree: "mti",
    plant: "mmea",
    animal: "mnyama",
    ton: "tani",
    other: "kipimo kingine",
  };

  return unit ? labels[unit] ?? unit : "";
}
