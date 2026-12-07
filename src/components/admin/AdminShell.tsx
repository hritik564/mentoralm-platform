'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useState,
  useRef,
  useEffect,
  createContext,
  useContext,
  useSyncExternalStore,
} from 'react';
import { useClerk } from '@clerk/nextjs';
import {
  DashboardThemeToggle,
  useDashboardTheme,
} from '../dashboard/theme/DashboardTheme';
import { AccountMenu } from '../auth/AccountMenu';
import { DashboardDialog } from '../dashboard/DashboardDialog';
import { AdminIcon } from './AdminIcon';
import Image from 'next/image';
import {
  adminWorkspaces,
  workspaceDestinations,
  adminWorkspaceForPath,
  visibleAdminSidebarGroups,
  adminSidebarItemIsActive,
} from '@/lib/admin/navigation';
import type { AccountIdentity } from '../auth/UserAvatar';
import { adminHref } from '@/lib/platform/domains';
import { adminPathPermission } from '@/lib/admin/permissions';
import type {
  AdminPermission,
  AdminAuthority,
} from '@/generated/prisma/client';
const sidebarPreferenceEvent = 'mentoralm-admin-sidebar-preference';
function subscribeSidebarPreference(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(sidebarPreferenceEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(sidebarPreferenceEvent, callback);
  };
}
function getSidebarPreference() {
  try {
    return localStorage.getItem('mentoralm-admin-sidebar-collapsed') === 'true';
  } catch {
    return false;
  }
}
function saveSidebarPreference(value: boolean) {
  try {
    localStorage.setItem('mentoralm-admin-sidebar-collapsed', String(value));
    window.dispatchEvent(new Event(sidebarPreferenceEvent));
  } catch {
    // The sidebar remains usable when browser storage is unavailable.
  }
}
const AccessContext = createContext<{
  authority: AdminAuthority | null;
  permissions: AdminPermission[];
}>({ authority: null, permissions: [] });
export const useAdminAccess = () => useContext(AccessContext);
const IdentityContext = createContext<AccountIdentity>({
  name: 'Admin',
  firstName: null,
  email: '',
  imageUrl: null,
});
export const useAdminIdentity = () => useContext(IdentityContext);
function AdminNavigation({
  path,
  permissions,
  onNavigate,
}: {
  path: string;
  permissions: AdminPermission[];
  onNavigate: () => void;
}) {
  return (
    <nav className="admin-primary-navigation" aria-label="Admin navigation">
      {visibleAdminSidebarGroups(permissions).map((group) => (
        <div
          className={`admin-nav-group admin-nav-group--${group.id}`}
          key={group.id}
        >
          {group.label && (
            <p className="admin-nav-group-label">{group.label}</p>
          )}
          {group.items.map((item) => (
            <Link
              key={item.id}
              href={adminHref(item.href)}
              aria-current={
                adminSidebarItemIsActive(path, item.href) ? 'page' : undefined
              }
              aria-label={item.label}
              title={item.label}
              onClick={onNavigate}
            >
              <AdminIcon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
function WorkspaceNavigation({
  path,
  permissions,
}: {
  path: string;
  permissions: AdminPermission[];
}) {
  const group = adminWorkspaceForPath(path);
  if (!group || group === 'overview') return null;
  const workspace = adminWorkspaces.find((w) => w.id === group)!;
  const internal =
    path === '/'
      ? '/admin'
      : path === '/admin' || path.startsWith('/admin/')
        ? path
        : `/admin${path}`;
  if (
    ['learning', 'people', 'inbox'].includes(group) &&
    internal === workspace.href
  )
    return null;
  const destinations = workspaceDestinations(group, permissions);
  return (
    <nav
      className="admin-workspace-navigation"
      aria-label={`${workspace.label} workspace`}
    >
      <span>{workspace.label}</span>
      {destinations.map((item) => (
        <Link
          key={item.href}
          href={adminHref(item.href)}
          aria-current={
            internal === item.href || internal.startsWith(`${item.href}/`)
              ? 'page'
              : undefined
          }
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
export function AdminShell({
  children,
  user,
  access,
}: {
  children: React.ReactNode;
  user: AccountIdentity;
  access: { authority: AdminAuthority | null; permissions: AdminPermission[] };
}) {
  const { theme } = useDashboardTheme(),
    { signOut } = useClerk(),
    path = usePathname(),
    [open, setOpen] = useState(false),
    collapsed = useSyncExternalStore(
      subscribeSidebarPreference,
      getSidebarPreference,
      () => false,
    ),
    navigationTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = matchMedia('(min-width: 851px)');
    const close = () => {
      if (media.matches) setOpen(false);
    };
    media.addEventListener('change', close);
    return () => media.removeEventListener('change', close);
  }, []);
  return (
    <AccessContext.Provider value={access}>
      <IdentityContext.Provider value={user}>
        <div
          className="admin-shell"
          data-admin-theme={theme}
          data-sidebar-collapsed={collapsed}
        >
          <a className="admin-skip" href="#admin-content">
            Skip to Admin content
          </a>
          <aside id="admin-sidebar" className="admin-sidebar">
            <Link
              className="admin-wordmark"
              href={adminHref('/admin')}
              aria-label="MentoraLM Admin dashboard"
            >
              <span className="admin-brand-mark" aria-hidden="true">
                <Image
                  src="/brand/mentoralm-logo.jpeg"
                  alt=""
                  width={1320}
                  height={864}
                  priority
                />
              </span>
              <span className="admin-brand-wordmark" aria-hidden="true">
                <Image
                  src="/brand/mentoralm-logo.jpeg"
                  alt=""
                  width={1320}
                  height={864}
                  priority
                />
              </span>
            </Link>
            <p className="admin-sidebar-context">ADMIN CONSOLE</p>
            <AdminNavigation
              path={path}
              permissions={access.permissions}
              onNavigate={() => setOpen(false)}
            />
            <div className="admin-sidebar-footer">
              <span className="admin-sidebar-monogram">M.</span>
              <div>
                <strong>One connected platform</strong>
                <p>Built for better learning.</p>
              </div>
            </div>
            <button
              className="admin-sidebar-toggle"
              type="button"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              onClick={() => saveSidebarPreference(!collapsed)}
            >
              <AdminIcon name={collapsed ? 'expand' : 'collapse'} />
              <span>{collapsed ? 'Expand' : 'Collapse'}</span>
            </button>
          </aside>
          {open && (
            <DashboardDialog
              id="admin-mobile-navigation"
              title="Admin navigation"
              onClose={() => setOpen(false)}
              className="admin-drawer"
            >
              <AdminNavigation
                path={path}
                permissions={access.permissions}
                onNavigate={() => setOpen(false)}
              />
            </DashboardDialog>
          )}
          <div className="admin-workspace">
            <header className="admin-topbar">
              <button
                ref={navigationTrigger}
                className="admin-icon-button admin-mobile-nav"
                aria-expanded={open}
                aria-controls="admin-mobile-navigation"
                aria-haspopup="dialog"
                onClick={() => setOpen(!open)}
                aria-label={
                  open ? 'Close Admin navigation' : 'Open Admin navigation'
                }
              >
                <AdminIcon name="menu" />
              </button>
              <span className="admin-topbar-title">
                {adminWorkspaces.find(
                  (w) => w.id === adminWorkspaceForPath(path),
                )?.label || 'Admin Console'}
              </span>
              <div className="admin-topbar-controls">
                <Link
                  className="admin-icon-button admin-notifications"
                  href={`${adminHref('/admin')}#needs-attention`}
                  aria-label="Notifications and items needing attention"
                  title="Notifications and items needing attention"
                >
                  <AdminIcon name="bell" />
                </Link>
                <DashboardThemeToggle className="admin-icon-button" />
                <span className="admin-role">
                  {access.authority === 'GOVERNANCE' ? 'Governance' : 'Admin'}
                </span>
                <AccountMenu
                  className="admin-account"
                  user={user}
                  links={[]}
                  onSignOut={() =>
                    signOut({ redirectUrl: adminHref('/admin') })
                  }
                />
              </div>
            </header>
            <main id="admin-content" className="admin-content">
              <WorkspaceNavigation
                path={path}
                permissions={access.permissions}
              />
              {!access.permissions.length ? (
                <section className="admin-card">
                  <h1>No permissions assigned</h1>
                  <p>
                    Your account can enter the Admin Console. A Governance
                    administrator must assign permissions before you can use its
                    operational areas.
                  </p>
                </section>
              ) : adminPathPermission(
                  path.startsWith('/admin') ? path : `/admin${path}`,
                ) &&
                !access.permissions.includes(
                  adminPathPermission(
                    path.startsWith('/admin') ? path : `/admin${path}`,
                  )!,
                ) ? (
                <section className="admin-card">
                  <h1>Access unavailable</h1>
                  <p>
                    Your current Admin permissions do not include this area.
                  </p>
                  <Link href={adminHref('/admin')}>Return to Overview</Link>
                </section>
              ) : (
                children
              )}
            </main>
          </div>
        </div>
      </IdentityContext.Provider>
    </AccessContext.Provider>
  );
}
export function AdminEntryFrame({ children }: { children: React.ReactNode }) {
  const { theme } = useDashboardTheme();
  return (
    <main className="admin-shell admin-entry" data-admin-theme={theme}>
      <header>
        <span className="admin-wordmark">
          Mentora<span>.</span>
        </span>
        <DashboardThemeToggle className="admin-icon-button" />
      </header>
      <section className="admin-entry-card">{children}</section>
    </main>
  );
}
export function AdminUnavailable({ retry = false }: { retry?: boolean }) {
  const { signOut } = useClerk();
  const [error, setError] = useState('');
  return (
    <>
      <h1>{retry ? 'Admin workspace unavailable' : 'Access denied'}</h1>
      <p>
        {retry
          ? 'Please try again in a moment.'
          : 'This account does not have access to the Admin Console.'}
      </p>
      {retry && (
        <button className="admin-button" onClick={() => location.reload()}>
          Try again
        </button>
      )}
      <button
        className="admin-button secondary"
        onClick={() =>
          signOut({ redirectUrl: adminHref('/admin') }).catch(() =>
            setError('Unable to log out. Please try again.'),
          )
        }
      >
        Log out
      </button>
      <p role="status">{error}</p>
    </>
  );
}
