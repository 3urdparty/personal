export const POSTS_PER_PAGE = 10

/**
 * Slice a list into pages of POSTS_PER_PAGE (#16). Page numbers are
 * 1-based and clamped into range, so page 1 is the newest posts and the
 * last page may hold fewer items.
 */
export function paginatePosts<T>(
  posts: T[],
  page: number,
): { items: T[]; currentPage: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(posts.length / POSTS_PER_PAGE))
  const currentPage = Math.min(Math.max(1, page), totalPages)
  const start = (currentPage - 1) * POSTS_PER_PAGE
  return {
    items: posts.slice(start, start + POSTS_PER_PAGE),
    currentPage,
    totalPages,
  }
}
