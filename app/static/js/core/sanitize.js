(function () {
    'use strict';

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>'"]/g, (character) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        })[character]);
    }

    function safeUrl(value) {
        const raw = String(value ?? '');
        if (!raw.startsWith('/static/audio/')) return '';
        return encodeURI(raw).replace(/'/g, '%27').replace(/"/g, '%22');
    }

    window.escapeHtml = escapeHtml;
    window.safeAudioUrl = safeUrl;
})();
