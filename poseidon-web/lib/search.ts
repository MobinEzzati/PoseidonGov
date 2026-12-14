/**
 * Fuzzy, case- and punctuation-insensitive company name search.
 *
 * A name matches when every word of the query appears somewhere in it, in
 * any order. Matches are ranked so a name that starts with the query beats
 * one where only a later word starts with it, which beats a match buried
 * inside a word (e.g. "lockheed" inside "antilockheed"); ties sort
 * alphabetically.
 */
export function searchNames(names: string[], query: string, limit = 8): string[] {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) return [];
  
    const queryWords = normalizedQuery.split(" ");
  
    const matches = names.filter((name) => {
      const normalizedName = normalize(name);
      return queryWords.every((word) => normalizedName.includes(word));
    });
  
    const ranked = matches.map((name) => ({
      name,
      rank: rankOf(normalize(name), normalizedQuery),
    }));
  
    ranked.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  
    return ranked.slice(0, limit).map((r) => r.name);
  }
  
  function normalize(value: string): string {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  
  function rankOf(normalizedName: string, normalizedQuery: string): number {
    if (normalizedName.startsWith(normalizedQuery)) return 0;
    if (normalizedName.split(" ").some((word) => word.startsWith(normalizedQuery))) {
      return 1;
    }
    return 2;
  }