// Kiểu dữ liệu đọc từ Supabase (viết tay; numeric về dạng string hoặc number tùy cột).

export type IngredientKind = "ingredient" | "packaging";

export type Ingredient = {
  id: string;
  name: string;
  unit: string;
  kind: IngredientKind;
  kcal_per_100g: number | null;
  fat_per_100g: number | null;
  low_stock_at: number | null;
  active: boolean;
};

export type IngredientStock = {
  id: string;
  name: string;
  unit: string;
  kind: IngredientKind;
  low_stock_at: number | null;
  active: boolean;
  qty_on_hand: number;
  current_unit_cost: number | null;
  last_unit_cost: number | null;
};

export type Batch = {
  id: string;
  purchase_id: string;
  ingredient_id: string;
  qty_in: number;
  total_price: number;
  unit_cost: number;
  qty_left: number;
  received_at: string;
};

export type Product = { id: string; name: string; retail_price: number };

export type RecipeVersion = {
  id: string;
  product_id: string;
  effective_from: string;
  note: string | null;
};

export type RecipeLine = {
  ingredient_id: string;
  name: string;
  unit: string;
  kind: IngredientKind;
  qty_per_loaf: number;
  cost: number | null;
  kcal: number | null;
  fat: number | null;
};

export type ActionState = { error?: string; ok?: string } | undefined;

export const KIND_LABEL: Record<IngredientKind, string> = {
  ingredient: "Nguyên liệu",
  packaging: "Bao bì",
};

export type Equipment = {
  id: string;
  name: string;
  bought_at: string;
  price: number;
  life_months: number;
  disposed_at: string | null;
  note: string | null;
};

/** Hàng của view equipment_status: khấu hao tính đến hôm nay. */
export type EquipmentStatus = Equipment & {
  monthly: number;
  months_used: number;
  accumulated: number;
  remaining: number;
  in_use: boolean;
};
