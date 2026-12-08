import { navigation } from '@/content/home';
import { ModulesDropdown } from './ModulesDropdown';

export function DesktopNav({ homeHref = '' }: { homeHref?: string }) {
  return (
    <nav aria-label="Main navigation" className="desktop-navigation">
      <ModulesDropdown />
      {navigation.slice(1).map((item) => (
        <a
          key={item.href}
          href={
            item.href.startsWith('mailto:')
              ? item.href
              : `${homeHref}${item.href}`
          }
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
