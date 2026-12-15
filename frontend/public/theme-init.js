(function () {
  try {
    var stored =
      window.localStorage.getItem('wegmarkerl-theme') ||
      window.localStorage.getItem('wegmarkerl.theme') ||
      'system';
    var prefersDark =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    var resolved =
      stored === 'dark' || (stored !== 'light' && prefersDark) ? 'dark' : 'light';
    var root = document.documentElement;
    if (resolved === 'dark') {
      root.dataset.theme = 'dark';
      root.classList.add('dark');
    } else {
      delete root.dataset.theme;
      root.classList.remove('dark');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'dark' ? '#0E1419' : '#F3F5F2');
    }
  } catch (_err) {
    // Ignore storage/DOM access issues in restricted contexts
  }
})();
