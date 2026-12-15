import commerceCopy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import reporting from '@makani/i18n/reporting.json';
import sponsors from '@makani/i18n/sponsors.json';
import operations from '@makani/i18n/staff-ops.json';

/**
 * @typedef {'clipboard-check' | 'flag' | 'users' | 'package' | 'inbox' | 'megaphone' | 'message-square' | 'tags' | 'map-pin' | 'book-open' | 'bar-chart' | 'file-text' | 'wrench' | 'dashboard' | 'layers'} AdminIconKey
 * @typedef {'emerald' | 'amber' | 'blue' | 'teal'} AdminGroupTone
 * @typedef {{id: string, label: string, description: string, href: string, icon: AdminIconKey}} AdminNavItem
 * @typedef {{id: string, title: string, tone: AdminGroupTone, items: AdminNavItem[]}} AdminNavGroup
 */

/**
 * Builds the role-aware categorized navigation structure for `@makani/admin`.
 * Mirrors existing RBAC rules verbatim:
 * - Moderation & Reports require `permitted` (`ADMIN` or `MODERATOR` with 2FA satisfied when required).
 * - Commerce, Data/Content, and System groups require `role === 'ADMIN'` and `permitted`.
 *
 * @param {{locale: 'ar' | 'en', role: string, permitted: boolean}} params
 * @returns {{
 *   homeHref: string,
 *   overviewHref: string,
 *   groups: AdminNavGroup[],
 *   quickActions: AdminNavItem[],
 * }}
 */
export function buildAdminNavigation({locale, role, permitted}) {
  const adminUi = messages[locale].adminUi;
  const desc = adminUi.sectionDesc;
  const ops = operations[locale];
  const comm = commerceCopy[locale];
  const rep = reporting[locale];
  const spon = sponsors[locale];
  const loc = messages[locale].locationAdmin;

  const moderationItems = /** @type {AdminNavItem[]} */ ([
    {
      id: 'moderation',
      label: ops.moderation,
      description: desc.moderation,
      href: `/${locale}/moderation`,
      icon: 'clipboard-check',
    },
    {
      id: 'reports',
      label: rep.queue,
      description: desc.reports,
      href: `/${locale}/reports`,
      icon: 'flag',
    },
  ]);

  /** @type {AdminNavGroup[]} */
  const groups = [];

  if (permitted) {
    groups.push({
      id: 'moderation',
      title: adminUi.groupModeration,
      tone: 'emerald',
      items: moderationItems,
    });
  }

  if (permitted && role === 'ADMIN') {
    groups.push(
      {
        id: 'commerce',
        title: adminUi.groupCommerce,
        tone: 'amber',
        items: [
          {
            id: 'users',
            label: ops.users,
            description: desc.users,
            href: `/${locale}/users`,
            icon: 'users',
          },
          {
            id: 'catalog',
            label: comm.catalog,
            description: desc.catalog,
            href: `/${locale}/commerce/catalog`,
            icon: 'package',
          },
          {
            id: 'plans',
            label: comm.planQueue,
            description: desc.plans,
            href: `/${locale}/commerce/plans`,
            icon: 'inbox',
          },
          {
            id: 'sponsored',
            label: spon.title,
            description: desc.sponsored,
            href: `/${locale}/sponsored-slots`,
            icon: 'megaphone',
          },
          {
            id: 'leads',
            label: comm.leadQueue,
            description: desc.leads,
            href: `/${locale}/commerce/compound-leads`,
            icon: 'message-square',
          },
        ],
      },
      {
        id: 'content',
        title: adminUi.groupContent,
        tone: 'blue',
        items: [
          {
            id: 'taxonomy',
            label: ops.taxonomy,
            description: desc.taxonomy,
            href: `/${locale}/settings/taxonomy`,
            icon: 'tags',
          },
          {
            id: 'locations',
            label: loc.title,
            description: desc.locations,
            href: `/${locale}/locations`,
            icon: 'map-pin',
          },
          {
            id: 'synonyms',
            label: ops.synonyms,
            description: desc.synonyms,
            href: `/${locale}/settings/synonyms`,
            icon: 'book-open',
          },
        ],
      },
      {
        id: 'system',
        title: adminUi.groupSystem,
        tone: 'teal',
        items: [
          {
            id: 'metrics',
            label: ops.metrics,
            description: desc.metrics,
            href: `/${locale}/operations/metrics`,
            icon: 'bar-chart',
          },
          {
            id: 'audit',
            label: ops.audit,
            description: desc.audit,
            href: `/${locale}/operations/audit`,
            icon: 'file-text',
          },
          {
            id: 'tools',
            label: ops.tools,
            description: desc.tools,
            href: `/${locale}/operations/tools`,
            icon: 'wrench',
          },
        ],
      },
    );
  }

  return {
    homeHref: `/${locale}/commerce`,
    overviewHref: `/${locale}`,
    groups,
    quickActions: permitted ? moderationItems : [],
  };
}
