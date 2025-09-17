"use strict";
const DEFAULT_SITES = [
    { title: 'Google', url: 'https://www.google.com', key: 'g' },
    { title: 'YouTube', url: 'https://www.youtube.com', key: 'y' },
    { title: 'Gmail', url: 'https://mail.google.com', key: 'm' }
];
chrome.runtime.onInstalled.addListener(async () => {
    const { sites } = await chrome.storage.sync.get('sites');
    if (!sites) {
        await chrome.storage.sync.set({ sites: DEFAULT_SITES });
    }
});
