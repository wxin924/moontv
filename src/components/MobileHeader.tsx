'use client';

import Link from 'next/link';
import { memo } from 'react';

import { BackButton } from './BackButton';
import { useSite } from './SiteProvider';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';

interface MobileHeaderProps {
  showBackButton?: boolean;
}

const MobileHeader = ({ showBackButton = false }: MobileHeaderProps) => {
  const { siteName } = useSite();

  return (
    <>
      <header className='md:hidden relative w-full bg-white/70 backdrop-blur-xl border-b border-gray-200/50 shadow-sm dark:bg-gray-900/70 dark:border-gray-700/50'>
        <div className='h-12 flex items-center justify-between px-4'>
          {/* 左侧：Logo 和返回按钮 */}
          <div className='flex items-center gap-3'>
            {showBackButton && <BackButton />}
            <Link
              href='/'
              className='text-xl font-bold text-green-600 tracking-tight hover:opacity-80 transition-opacity'
            >
              {siteName}
            </Link>
          </div>

          {/* 右侧按钮 */}
          <div className='flex items-center gap-2'>
            <ThemeToggle />
            <UserMenu />
          </div>
        </div>
      </header>
    </>
  );
};

// 使用 React.memo 优化，避免父组件更新时导致不必要的重新渲染
export default memo(MobileHeader);
