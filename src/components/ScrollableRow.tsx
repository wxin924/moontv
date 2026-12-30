import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface ScrollableRowProps {
  children: React.ReactNode;
  scrollDistance?: number;
  featured?: boolean;
}

export default function ScrollableRow({
  children,
  scrollDistance = 1000,
  featured = false,
}: ScrollableRowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showLeftScroll, setShowLeftScroll] = useState(false);
  const [showRightScroll, setShowRightScroll] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const checkScroll = () => {
    if (containerRef.current) {
      const { scrollWidth, clientWidth, scrollLeft } = containerRef.current;

      // 计算是否需要左右滚动按钮
      const threshold = 1; // 容差值，避免浮点误差
      const canScrollRight =
        scrollWidth - (scrollLeft + clientWidth) > threshold;
      const canScrollLeft = scrollLeft > threshold;

      setShowRightScroll(canScrollRight);
      setShowLeftScroll(canScrollLeft);
    }
  };

  useEffect(() => {
    // 多次延迟检查，确保内容已完全渲染
    checkScroll();

    // 监听窗口大小变化
    window.addEventListener('resize', checkScroll);

    // 创建一个 ResizeObserver 来监听容器大小变化
    const resizeObserver = new ResizeObserver(() => {
      // 延迟执行检查
      checkScroll();
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener('resize', checkScroll);
      resizeObserver.disconnect();
    };
  }, [children]); // 依赖 children，当子组件变化时重新检查

  // 添加一个额外的效果来监听子组件的变化
  useEffect(() => {
    if (containerRef.current) {
      // 监听 DOM 变化
      const observer = new MutationObserver(() => {
        setTimeout(checkScroll, 100);
      });

      observer.observe(containerRef.current, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class'],
      });

      return () => observer.disconnect();
    }
  }, []);

  const scroll = (direction: number) => {
    const row = containerRef.current;
    if (!row) return;
    const gap = parseFloat(getComputedStyle(row).columnGap);
    // 触屏按整排翻页，末页由浏览器限制滚动距离。
    const distance = gap ? row.clientWidth + gap : scrollDistance;
    row.scrollBy({
      left: direction * distance,
      behavior: 'smooth',
    });
  };

  return (
    <div
      className='relative'
      onMouseEnter={() => {
        setIsHovered(true);
        // 当鼠标进入时重新检查一次
        checkScroll();
      }}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        ref={containerRef}
        className={`shelf-track flex space-x-6 wide:space-x-0 overflow-x-auto scrollbar-hide wide:snap-x wide:snap-mandatory wide:overscroll-x-contain py-1 sm:py-2 pb-12 sm:pb-14 px-4 sm:px-6 wide:p-0 ${
          featured ? 'feature-track' : ''
        }`}
        onScroll={checkScroll}
      >
        {children}
      </div>
      {[
        { visible: showLeftScroll, direction: -1, Icon: ChevronLeft },
        { visible: showRightScroll, direction: 1, Icon: ChevronRight },
      ].map(({ visible, direction, Icon }) =>
        visible ? (
          <button
            key={direction}
            aria-label={direction < 0 ? '向左翻页' : '向右翻页'}
            onClick={() => scroll(direction)}
            className={`hidden sm:flex absolute top-[40%] wide:top-1/2 wide:h-14 wide:w-14 -translate-y-1/2 z-[600] wide:z-10 w-12 h-12 items-center justify-center bg-white/95 rounded-full shadow-lg border border-gray-200 hover:bg-white dark:bg-gray-800/90 dark:hover:bg-gray-700 dark:border-gray-600 transition-opacity wide:opacity-100 ${
              direction < 0
                ? '-left-7 wide:-left-[60px]'
                : '-right-7 wide:-right-[60px]'
            } ${isHovered ? 'opacity-100' : 'opacity-0'}`}
          >
            <Icon className='w-6 h-6 text-gray-600 dark:text-gray-300' />
          </button>
        ) : null
      )}
    </div>
  );
}
