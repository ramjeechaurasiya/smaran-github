/**
 * Shared pluralization and formatting helpers.
 */

/**
 * Returns singular when count is 1 (or -1), plural otherwise.
 * Examples:
 *   pluralize(1, 'call', 'calls') -> 'call'
 *   pluralize(2, 'call', 'calls') -> 'calls'
 *   pluralize(1, 'page', 'pages') -> 'page'
 *   pluralize(10, 'page', 'pages') -> 'pages'
 *   pluralize(1, 'action', 'actions') -> 'action'
 *   pluralize(30, 'action', 'actions') -> 'actions'
 *   pluralize(1, 'message', 'messages') -> 'message'
 *   pluralize(10, 'message', 'messages') -> 'messages'
 */
export function pluralize(count: number, singular: string, plural: string): string {
  return Math.abs(count) === 1 ? singular : plural;
}

export function formatWithPlural(count: number, singular: string, plural: string): string {
  return `${count} ${pluralize(count, singular, plural)}`;
}
