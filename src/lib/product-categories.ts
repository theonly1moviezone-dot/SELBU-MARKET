export const PRODUCT_CATEGORIES = [
  { value: "Electronics", label: "Electronics", swahili: "Elektroniki" },
  { value: "Phones & Tablets", label: "Phones & Tablets", swahili: "Simu na Tablet" },
  { value: "Fashion", label: "Fashion", swahili: "Mitindo na Mavazi" },
  { value: "Shoes", label: "Shoes", swahili: "Viatu" },
  { value: "Bags & Accessories", label: "Bags & Accessories", swahili: "Mabegi na Vifaa" },
  { value: "Home & Furniture", label: "Home & Furniture", swahili: "Nyumbani na Samani" },
  { value: "Beauty & Health", label: "Beauty & Health", swahili: "Urembo na Afya" },
  { value: "Sports & Fitness", label: "Sports & Fitness", swahili: "Michezo na Mazoezi" },
  { value: "Animals & Plants", label: "Animals & Plants", swahili: "Wanyama na Mimea" },
  { value: "Food & Drinks", label: "Food & Drinks", swahili: "Vyakula na Vinywaji" },
  { value: "Other", label: "Other", swahili: "Bidhaa Nyingine" },
] as const;

export function getCategoryLabel(value: string, language: "sw" | "en" = "sw") {
  const category = PRODUCT_CATEGORIES.find((item) => item.value === value);
  return category ? (language === "sw" ? category.swahili : category.label) : value;
}
