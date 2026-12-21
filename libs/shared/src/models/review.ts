export type ReviewStatus = 'PENDING' | 'APPROVED' | 'HIDDEN';

export interface ReviewInput {
  displayName: string;
  rating: number;
  comment: string;
}

export interface PublicReview extends ReviewInput {
  id: string;
  createdAt: string;
}

export interface AdminReview extends PublicReview {
  status: ReviewStatus;
  updatedAt: string;
}

export interface ReviewPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
