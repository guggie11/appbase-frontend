/** "category-groups" -> "Category groups": readable without a per-module map,
 *  so modules from the generator get a label with no frontend change. */
export function moduleLabel(module: string): string {
  const words = module.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
