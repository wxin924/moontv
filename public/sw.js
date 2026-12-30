// 升级后撤销旧版仅用于保存视频文件的 worker，保留站点数据和播放缓存。
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => {
  event.waitUntil(self.registration.unregister());
});
