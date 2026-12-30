import { localStorageService } from './localStorage';

class SearchService {
  /**
   * Search every task by title, description and #tag.
   *
   * Still returns a grouped object instead of a bare array: Notes used to be
   * the second group, and the command palette renders whatever groups it is
   * handed, so a third one can be added back without touching the caller.
   *
   * @param {string} query - Search query
   * @returns {{ tasks: Array }} Grouped search results
   */
  searchAll(query) {
    if (!query || query.trim().length === 0) {
      return { tasks: [] };
    }

    const searchTerm = query.toLowerCase().trim();
    // Every word has to appear in the title, the description or a tag, as in the palette's commands.
    const words = searchTerm.split(/\s+/);
    // A task the whole query finds as typed keeps the place it had before words were matched apart.
    const band = new Map();
    const results = {
      tasks: []
    };

    // Search Tasks
    const tasks = localStorageService.getTasks();
    tasks.forEach(task => {
      const inTitle = (word) => task.title?.toLowerCase().includes(word);
      const inDescription = (word) => task.description?.toLowerCase().includes(word);
      // Tags are stored without the # they are shown and typed with.
      const inTags = (word) => {
        const tagTerm = word.replace(/^#/, '');
        return tagTerm !== '' && task.tags?.some(tag => tag.toLowerCase().includes(tagTerm));
      };
      const matchesTitle = words.every(inTitle);
      const matchesDescription = words.every(inDescription);
      const matchesTags = words.every((word) => inTitle(word) || inDescription(word) || inTags(word));

      if (matchesTitle || matchesDescription || matchesTags) {
        const hit = {
          ...task,
          matchType: matchesTitle ? 'title' : matchesDescription ? 'description' : 'tag',
        };
        const asTyped = inTitle(searchTerm) ? 0 : inDescription(searchTerm) || inTags(searchTerm) ? 1 : null;
        band.set(hit, asTyped ?? (matchesTitle ? 2 : 3));
        results.tasks.push(hit);
      }
    });

    // Sort results by relevance (title matches first, then the rest)
    results.tasks.sort((a, b) => {
      if (band.get(a) !== band.get(b)) return band.get(a) - band.get(b);
      return new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt);
    });

    return results;
  }

  /**
   * Get total result count
   * @param {Object} results - Search results object
   * @returns {number} Total count
   */
  getTotalCount(results) {
    return results.tasks?.length || 0;
  }
}

export const searchService = new SearchService();
export default searchService;

