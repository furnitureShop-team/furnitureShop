export interface Category {
  id: number | string;
  title: string;
  image?: string;
  slug?: string;
}

export interface Product {
  id: number | string;
  title: string;
  category: string | Category;
  price: number;
  image: string;
  description?: string;
}
