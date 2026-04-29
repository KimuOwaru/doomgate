import type { EquipSlot, ProductEquipSlot } from "./api.functions";

// Labels dos slots físicos (avatar)
export const SLOT_LABELS: Record<EquipSlot, string> = {
  head: "Cabeça",
  hair: "Cabelo",
  neck: "Pescoço",
  shoulders: "Ombros",
  torso: "Torso",
  shirt: "Camisa",
  waist: "Cintura",
  legs: "Calça",
  hand_left: "Mão esquerda",
  hand_right: "Mão direita",
  tool_1: "Ferramenta",
  tool_2: "Ferramenta",
};

// Labels dos tipos de slot que o admin escolhe ao criar produto
export const PRODUCT_SLOT_LABELS: Record<ProductEquipSlot, string> = {
  head: "Cabeça",
  hair: "Cabelo",
  neck: "Pescoço",
  shoulders: "Ombros",
  torso: "Torso",
  shirt: "Camisa",
  waist: "Cintura",
  legs: "Calça",
  hand_left: "Mão esquerda",
  hand_right: "Mão direita",
  tool: "Ferramenta",
};

// Layout do avatar: ordem visual dos slots
export const SLOT_LAYOUT: { slot: EquipSlot; row: number; col: number }[] = [
  { slot: "hair", row: 0, col: 1 },
  { slot: "head", row: 1, col: 1 },
  { slot: "neck", row: 2, col: 1 },
  { slot: "shoulders", row: 3, col: 0 },
  { slot: "torso", row: 3, col: 1 },
  { slot: "hand_left", row: 4, col: 0 },
  { slot: "shirt", row: 4, col: 1 },
  { slot: "hand_right", row: 4, col: 2 },
  { slot: "waist", row: 5, col: 1 },
  { slot: "legs", row: 6, col: 1 },
  { slot: "tool_1", row: 7, col: 0 },
  { slot: "tool_2", row: 7, col: 2 },
];

// Slots físicos que aceitam um produto com determinado slot lógico
export function physicalSlotsFor(productSlot: ProductEquipSlot | EquipSlot): EquipSlot[] {
  if (productSlot === "tool" || productSlot === "tool_1" || productSlot === "tool_2") {
    return ["tool_1", "tool_2"];
  }
  return [productSlot as EquipSlot];
}
