import { BackButton } from './BackButton';
import MobileBottomNav from './MobileBottomNav';
import MobileHeader from './MobileHeader';
import Sidebar from './Sidebar';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';
import WideNavigation from './WideNavigation';

interface PageLayoutProps {
  children: React.ReactNode;
  activePath?: string;
}

const PageLayout = ({ children, activePath = '/' }: PageLayoutProps) => {
  const browse = activePath !== '/play' && activePath !== '/admin';
  return (
    <div className='w-full min-h-screen'>
      {/* 移动端头部 */}
      <MobileHeader showBackButton={['/play'].includes(activePath)} />

      {/* 主要布局容器 */}
      <div
        className={`flex md:grid md:grid-cols-[auto_1fr] w-full min-h-screen md:min-h-auto ${
          browse ? 'wide:block' : ''
        }`}
      >
        {/* 侧边栏 - 桌面端显示，移动端隐藏 */}
        <div className={`hidden md:block ${browse ? 'wide:hidden' : ''}`}>
          <Sidebar
            activePath={
              browse && activePath.startsWith('/?') ? '/' : activePath
            }
          />
        </div>

        {/* 主内容区域 */}
        <div className='relative min-w-0 flex-1 transition-all duration-300'>
          {/* 桌面端左上角返回按钮 */}
          {['/play'].includes(activePath) && (
            <div className='absolute top-3 wide:top-2 left-1 z-20 hidden md:flex'>
              <BackButton />
            </div>
          )}

          {/* 桌面端顶部按钮 */}
          <header
            className={`absolute top-2 right-4 z-20 hidden md:flex items-center gap-2 ${
              browse
                ? 'browse-header wide:sticky wide:top-0 wide:right-auto'
                : ''
            }`}
          >
            {browse && <WideNavigation activePath={activePath} />}
            <ThemeToggle />
            <UserMenu />
          </header>

          {/* 主内容 */}
          <main
            className='flex-1 md:min-h-0 mb-14 md:mb-0'
            style={{
              paddingBottom: 'calc(3.5rem + env(safe-area-inset-bottom))',
            }}
          >
            {children}
          </main>
        </div>
      </div>

      {/* 移动端底部导航 */}
      <div className='md:hidden'>
        <MobileBottomNav activePath={activePath} />
      </div>
    </div>
  );
};

export default PageLayout;
