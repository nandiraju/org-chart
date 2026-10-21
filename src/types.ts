export interface Member {
  id: string;
  parentId: string;
  name: string;
  role: string;
  imageUrl?: string;
  details?: string;
}

export interface SavedChart {
  id: string;
  name: string;
  data: Member[];
}

export type Layout = 'top' | 'left' | 'bottom' | 'right';
export type Theme = 'dark' | 'light';
