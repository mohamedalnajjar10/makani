import {Cairo, IBM_Plex_Mono, IBM_Plex_Sans} from 'next/font/google';
import {notFound} from 'next/navigation';
import {getAdminFactorStatus, getMe} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import operations from '@makani/i18n/staff-ops.json';
import '@makani/ui/styles.css';
import {AdminConsoleShell} from '../../components/admin-console-shell.jsx';
import {buildAdminNavigation} from '../../components/admin-nav-config.mjs';
import {signOutStaff} from './commerce/actions.mjs';
import {staffOptions} from './commerce/session.mjs';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-cairo',
  display: 'swap',
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

/** @param {{params: Promise<{locale: string}>}} props */
export async function generateMetadata({params}) {
  const {locale} = await params;
  return {
    title: locale === 'en' ? 'Makani — Admin Console' : 'مكاني — لوحة الإدارة',
    robots: {index: false, follow: false},
  };
}

/** @param {{children: import('react').ReactNode, params: Promise<{locale: string}>}} props */
export default async function Layout({children, params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();

  const options = await staffOptions();
  const profile = options.headers.has('authorization') ? await getMe(options).catch(() => null) : null;
  const isStaff = profile?.status === 200 && ['ADMIN', 'MODERATOR'].includes(profile.data.role);
  const factor = isStaff ? await getAdminFactorStatus(options).catch(() => null) : null;
  const permitted = factor?.status === 200 && (!factor.data.required || Boolean(factor.data.verifiedUntil));

  const dict = messages[locale];
  const ops = operations[locale];
  const nav = isStaff
    ? buildAdminNavigation({locale, role: profile.data.role, permitted})
    : null;
  const roleKey = /** @type {keyof typeof ops.roles} */ (isStaff ? profile.data.role : 'ADMIN');

  return (
    <html
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className={`${cairo.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--background)] text-[var(--foreground)] antialiased">
        {isStaff && nav ? (
          <AdminConsoleShell
            locale={locale}
            brandTitle={dict.admin}
            brandSubtitle={dict.adminUi.subtitle}
            securityBadge={dict.adminUi.securityBadge}
            dashboardLabel={dict.adminUi.navDashboard}
            overviewLabel={dict.adminUi.navOverview}
            homeHref={nav.homeHref}
            overviewHref={nav.overviewHref}
            groups={nav.groups}
            profile={{
              fullName: profile.data.fullName,
              role: profile.data.role,
              roleLabel: ops.roles[roleKey] || profile.data.role,
            }}
            logoutLabel={dict.identity.logout}
            switchLocaleLabel={dict.nav.switchLocale}
            menuOpenLabel={dict.adminUi.navMenuOpen}
            menuCloseLabel={dict.adminUi.navMenuClose}
            signOutAction={signOutStaff.bind(null, locale)}
          >
            {children}
          </AdminConsoleShell>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
