// Ensure proper base path for resources
(function () {
    // Get extension ID from current URL
    const match = window.location.href.match(/chrome-extension:\/\/([^/]+)/);
    if (match) {
        const extensionId = match[1];
        const base = document.createElement('base');
        base.href = `chrome-extension://${extensionId}/extension/`;
        document.head.insertBefore(base, document.head.firstChild);
        console.log('Base href set to:', base.href);
    } else {
        console.warn('Could not determine extension ID from URL:', window.location.href);
    }
})();
