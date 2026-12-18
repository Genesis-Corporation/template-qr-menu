import rawMenu from "./menu.json";

export type Size = { size: string; price: number };
export type Item = {
  id?: string;
  name: string;
  image?: string | null;
  sizes: Size[];
};
export type MenuCategory = {
  id?: string;
  category: string;
  items: Item[];
};
export type QrMenuPayload = {
  schemaVersion: number;
  restaurantName: string;
  subtitle?: string;
  tagline?: string;
  updatedAt?: string;
  categories: MenuCategory[];
};

export const menuData: QrMenuPayload = rawMenu as QrMenuPayload;
export const menu: MenuCategory[] = menuData.categories;

export default menu;
