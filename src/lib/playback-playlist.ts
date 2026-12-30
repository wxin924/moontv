// 播放缓存使用的 HLS 播放列表解析器，保留 get-m3u8 改编的解析逻辑。
import {
  stripAdSegmentsByMediaProfile,
  stripAdSegmentsFromM3U8,
} from './ad-filter';
import { inferHeightFromBitrate } from './hls-quality';
import { fetchMediaUrl } from './url-guard';
import { type SegmentByteRange, parseByteRange } from './video-byte-range';
import { probeSegmentProfileCacheFirst } from './video-cache';

interface PlaybackPlaylist {
  url: string;
  tsUrlList: string[];
  isLive: boolean;
  segmentByteRanges: Array<SegmentByteRange | undefined>;
  durationSecond: number;
  segmentDurations: number[];
}

/**
 * 应用URL - 处理相对路径和绝对路径
 *
 * 必须使用标准 URL 解析：手写字符串拼接不会归一化 `../`，也不会剥离 base 的
 * query，导致解析结果与 hls.js（内部用 `new URL(target, base)`）不一致。
 * 一旦不一致，播放器请求的片段 URL 与预取写入缓存的 key 就对不上，缓存永远 0 命中。
 */
export function applyURL(targetURL: string, baseURL: string): string {
  try {
    return new URL(targetURL, baseURL).href;
  } catch {
    return targetURL;
  }
}

/**
 * 检查是否为主播放列表（Master Playlist）
 */
function isMasterPlaylist(m3u8Content: string): boolean {
  // 主播放列表包含 #EXT-X-STREAM-INF 标签
  return m3u8Content.includes('#EXT-X-STREAM-INF');
}

/**
 * 主播放列表的选档偏好。
 *
 * 不传时沿用历史行为（取最高带宽）；传入 `height` 后优先匹配该画面高度，
 * 使预取器缓存的分片与用户当前选择的画质一致——否则用户手动切到 480p 后，
 * 预取器仍在缓存 1080p 的分片，命中率会直接掉到 0。
 */
export interface PreferredVariant {
  /** 期望的画面高度（如 1080）。null / undefined 表示"最高带宽" */
  height?: number | null;
  signal?: AbortSignal;
  /** 非浏览器环境解析嵌套播放列表时，沿用原有地址校验。 */
  validateUrls?: boolean;
  /**
   * 浏览器侧直连播放列表失败（CORS / 反盗链 403 / DNS）时，允许改走同源
   * `/api/m3u8?url=` 代理重试。
   *
   * 只能由客户端开启。`validateUrls` 为 true 时一律忽略此开关。
   */
  allowProxyFallback?: boolean;
  /**
   * 解析前剔除广告分片（点播列表）。
   *
   * 预取器必须与播放器使用同一份过滤结果，否则预取器会按「含广告」的
   * 时间轴记录 startTime/endTime，与 hls.js 的播放时间对不上。
   */
  dropAds?: boolean;
  /**
   * 去广告时额外探测分片媒体参数（画面宽高）。
   *
   * 采集站的 VIP 线路把广告重新编码后拼进正片，播放列表里没有任何结构
   * 特征，只能读分片头部的 SPS 才能识别（见 `@/lib/ad-filter`）。
   * 只能在浏览器侧开启：服务端解析不应额外拉取大量分片头。
   */
  probeMediaProfile?: boolean;
}

/** 从 `RESOLUTION=1920x1080` 中取出高度 */
function parseResolutionHeight(resolution?: string): number {
  if (!resolution) return 0;
  const matched = resolution.match(/^\d+x(\d+)$/);
  if (!matched) return 0;
  const height = Number.parseInt(matched[1], 10);
  return Number.isFinite(height) && height > 0 ? height : 0;
}

/**
 * 从主播放列表中提取子播放列表URL。
 *
 * `preferred.height` 存在且列表里带得出分辨率时：同高度优先，其次取更高的
 * 最低档，再其次取更低的最高档——保证不会因为"没有完全一致的高度"而回退到
 * 最高带宽（那等于忽略用户选择）。
 */
function extractSubPlaylistUrl(
  m3u8Content: string,
  baseUrl: string,
  preferred?: PreferredVariant
): string | null {
  const lines = m3u8Content.split('\n');

  // 查找所有子播放列表
  const playlists: Array<{
    url: string;
    bandwidth?: number;
    resolution?: string;
  }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (line.startsWith('#EXT-X-STREAM-INF')) {
      // 提取带宽信息
      const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/);
      const resolutionMatch = line.match(/RESOLUTION=([\dx]+)/);

      // 下一行应该是播放列表URL
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        if (nextLine && !nextLine.startsWith('#')) {
          playlists.push({
            url: applyURL(nextLine, baseUrl),
            bandwidth: bandwidthMatch ? parseInt(bandwidthMatch[1]) : undefined,
            resolution: resolutionMatch ? resolutionMatch[1] : undefined,
          });
        }
      }
    }
  }

  if (playlists.length === 0) {
    return null;
  }

  const targetHeight = preferred?.height ?? null;
  if (targetHeight && targetHeight > 0) {
    // 没有 `RESOLUTION` 的源站只能按带宽推断高度。这里与播放侧
    // （`hls-quality.resolveLevelHeight`）共用同一套推断规则：两边不一致
    // 会让预取到的档位和用户选中的档位错开，缓存命中率直接归零。
    const withHeight = playlists
      .map((item) => ({
        ...item,
        height:
          parseResolutionHeight(item.resolution) ||
          inferHeightFromBitrate(item.bandwidth),
      }))
      .filter((item) => item.height > 0);

    if (withHeight.length > 0) {
      const exact = withHeight.filter((item) => item.height === targetHeight);
      let pool = exact;
      if (pool.length === 0) {
        const higher = withHeight
          .filter((item) => item.height > targetHeight)
          .sort((a, b) => a.height - b.height);
        pool =
          higher.length > 0
            ? higher.filter((item) => item.height === higher[0].height)
            : withHeight
                .filter((item) => item.height < targetHeight)
                .sort((a, b) => b.height - a.height)
                .slice(0, 1);
      }
      if (pool.length > 0) {
        pool.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
        return pool[0].url;
      }
    }
  }

  // 未指定偏好，或列表里没有任何分辨率信息：取最高带宽
  playlists.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));

  return playlists[0].url;
}

/** 浏览器侧可用的播放列表代理地址；同源地址没必要绕代理，直接返回 null */
function playlistProxyUrl(target: string): string | null {
  if (typeof window === 'undefined') return null;
  const origin = window.location?.origin;
  if (!origin) return null;
  try {
    const parsed = new URL(target);
    if (parsed.origin === origin) return null;
    return `/api/m3u8?url=${encodeURIComponent(parsed.href)}`;
  } catch {
    return null;
  }
}

/**
 * 拉取播放列表文本。
 *
 * 采集站的 m3u8 普遍带反盗链：浏览器直连会因为 `Origin` / `Referer` 被
 * 403，且响应缺少 `Access-Control-Allow-Origin`，控制台只会留下一条
 * "blocked by CORS policy"，预取队列随之直接报「播放列表解析失败」。
 * 分片下载早就有同源代理兜底，播放列表没有，于是整条预热链路在这里断掉。
 *
 * 代理只作为传输通道：相对地址仍必须相对**原始播放列表地址**解析，
 * 否则 `segment.ts` 会被解析到 MoonTV 自己的域名下。
 */
async function fetchPlaylistResponse(
  target: string,
  preferred?: PreferredVariant
): Promise<{ response: Response; baseUrl: string }> {
  const fetchDirect = () =>
    preferred?.validateUrls
      ? fetchMediaUrl(target, { signal: preferred.signal })
      : fetch(target, { signal: preferred?.signal });

  try {
    const response = await fetchDirect();
    if (!response.ok) {
      throw new Error(`M3U8 request failed: ${response.status}`);
    }
    // Relative URIs are relative to the final URL after redirects.
    return { response, baseUrl: response.url || target };
  } catch (error) {
    if (preferred?.signal?.aborted) throw error;
    // 启用服务端 URL 校验时不回退到客户端代理。
    const proxy =
      preferred?.allowProxyFallback && !preferred.validateUrls
        ? playlistProxyUrl(target)
        : null;
    if (!proxy) throw error;

    const response = await fetch(proxy, { signal: preferred?.signal });
    if (!response.ok) {
      const detail =
        error instanceof Error && error.message
          ? `（直连失败：${error.message}）`
          : '';
      throw new Error(`M3U8 request failed: ${response.status}${detail}`);
    }
    return { response, baseUrl: target };
  }
}

async function fetchPlaylistText(
  target: string,
  preferred?: PreferredVariant
): Promise<{ text: string; baseUrl: string }> {
  const { response, baseUrl } = await fetchPlaylistResponse(target, preferred);
  return { text: await response.text(), baseUrl };
}

/**
 * 去广告的播放列表处理。
 *
 * 默认只做结构特征过滤；`probeMediaProfile` 打开时再加一层分片媒体参数
 * 探测（读每个块首分片的前 4KB，按画面尺寸 + 帧率找出另一套编码的广告块）。
 * 探测只允许在浏览器侧发生，且任何异常都要退回同步版本。
 *
 * 这里必须和播放器 Loader 用**同一个**探测函数（缓存优先）：预取器走网络、
 * 播放器走缓存的话，遇到直连 403 的源就会出现「播放器删了广告、预取器没删」，
 * 两边的分片时间轴相差一个广告时长。
 */
async function filterPlaylistAds(
  playlistText: string,
  baseUrl: string,
  preferred: PreferredVariant
): Promise<string> {
  const canProbe =
    preferred.probeMediaProfile === true &&
    !preferred.validateUrls &&
    typeof window !== 'undefined';
  if (!canProbe) return stripAdSegmentsFromM3U8(playlistText);
  try {
    return await stripAdSegmentsByMediaProfile(playlistText, {
      baseUrl,
      probe: probeSegmentProfileCacheFirst,
    });
  } catch {
    return stripAdSegmentsFromM3U8(playlistText);
  }
}

/**
 * 解析M3U8文件（支持主播放列表自动解析）
 *
 * @param preferred 主播放列表的选档偏好，透传到递归的子播放列表解析
 */
export async function parseM3U8(
  url: string,
  depth = 0,
  preferred?: PreferredVariant
): Promise<PlaybackPlaylist> {
  // 防止无限递归
  if (depth > 5) {
    throw new Error('M3U8 解析层级过深，可能存在循环引用');
  }

  const { text: playlistText, baseUrl } = await fetchPlaylistText(
    url,
    preferred
  );
  url = baseUrl;
  const m3u8Str = preferred?.dropAds
    ? await filterPlaylistAds(playlistText, baseUrl, preferred)
    : playlistText;

  if (m3u8Str.substring(0, 7).toUpperCase() !== '#EXTM3U') {
    throw new Error('无效的 m3u8 链接');
  }

  // 检查是否为主播放列表
  if (isMasterPlaylist(m3u8Str)) {
    const subPlaylistUrl = extractSubPlaylistUrl(m3u8Str, url, preferred);

    if (!subPlaylistUrl) {
      throw new Error('无法从主播放列表中提取子播放列表');
    }

    // 递归解析子播放列表
    return parseM3U8(subPlaylistUrl, depth + 1, preferred);
  }

  const task: PlaybackPlaylist = {
    url,
    tsUrlList: [],
    isLive: !/^#EXT-X-ENDLIST\s*$/m.test(m3u8Str),
    segmentByteRanges: [],
    durationSecond: 0,
    segmentDurations: [],
  };

  // 提取 ts 视频片段地址和每个片段的时长
  const lines = m3u8Str.split('\n');
  let lastDuration: number | null = null;
  let pendingByteRange: string | undefined;
  let previousUrl: string | undefined;
  let previousRange: SegmentByteRange | undefined;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('#EXTINF:')) {
      lastDuration = parseFloat(line.split('#EXTINF:')[1]);
      task.durationSecond += lastDuration;
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      pendingByteRange = line.slice('#EXT-X-BYTERANGE:'.length);
    } else if (/^[^#]/.test(line) && line.trim()) {
      const tsUrl = applyURL(line.trim(), url);
      const range =
        pendingByteRange === undefined
          ? undefined
          : parseByteRange(
              pendingByteRange,
              previousUrl === tsUrl ? previousRange?.end : undefined
            );
      task.tsUrlList.push(tsUrl);
      task.segmentByteRanges.push(range);
      previousUrl = tsUrl;
      previousRange = range;
      pendingByteRange = undefined;
      // 记录每个片段的时长
      task.segmentDurations.push(lastDuration ?? 0);
      lastDuration = null;
    }
  }

  return task;
}
