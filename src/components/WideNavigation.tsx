'use client';

import { History, Moon, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useSite } from './SiteProvider';

export default function WideNavigation({ activePath }: { activePath: string }) {
  const { siteName } = useSite();
  const router = useRouter();
  const [custom, setCustom] = useState(false);

  useEffect(() => {
    const config = (
      window as Window & {
        RUNTIME_CONFIG?: { CUSTOM_CATEGORIES?: unknown[] };
      }
    ).RUNTIME_CONFIG;
    setCustom(Boolean(config?.CUSTOM_CATEGORIES?.length));
  }, []);

  const links = [
    ['推荐', '/'],
    ['电视剧', '/douban?type=tv'],
    ['电影', '/douban?type=movie'],
    ['综艺', '/douban?type=show'],
    ...(custom ? [['自定义', '/douban?type=custom']] : []),
    ['收藏夹', '/?tab=favorites'],
  ];
  return (
    <>
      <Link href='/' className='wide-brand hidden wide:flex'>
        <Moon aria-hidden fill='currentColor' size={32} />
        <span className='truncate'>{siteName}</span>
      </Link>
      <nav aria-label='频道' className='wide-channels hidden wide:flex'>
        {links.map(([label, href]) => (
          <Link
            key={href}
            href={href}
            aria-current={activePath === href ? 'page' : undefined}
            onClick={() => {
              if (activePath === href) {
                document.body.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          >
            {label}
          </Link>
        ))}
      </nav>
      {activePath !== '/search' && (
        <form
          className='wide-search hidden wide:flex bg-white dark:bg-slate-800'
          role='search'
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem(
              'q'
            ) as HTMLInputElement;
            const term = input.value.trim();
            input.blur();
            router.push(
              term ? '/search?q=' + encodeURIComponent(term) : '/search'
            );
          }}
        >
          <input
            name='q'
            aria-label='搜索影片'
            placeholder='搜索影片'
            autoComplete='off'
            enterKeyHint='search'
          />
          <button aria-label='搜索' type='submit'>
            <Search size={27} />
          </button>
        </form>
      )}
      <Link
        href='/?tab=history'
        className='wide-history hidden wide:grid'
        aria-label='观看历史'
        aria-current={activePath === '/?tab=history' ? 'page' : undefined}
      >
        <History size={28} />
      </Link>
    </>
  );
}
