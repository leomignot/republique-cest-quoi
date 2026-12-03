(() => {
  const KEY = "repu-theme";
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("theme");
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(
    window.location.hostname,
  );

  let theme = isLocal ? "punk" : "sobre";
  let storageAvailable = false;

  try {
    if (requested === "punk" || requested === "sobre") {
      localStorage.setItem(KEY, requested);
      theme = requested;
      storageAvailable = true;
    } else {
      const stored = localStorage.getItem(KEY);
      if (stored === "punk" || stored === "sobre") {
        theme = stored;
        storageAvailable = true;
      }
    }
  } catch (e) {
    // localStorage pas disponible (cookies bloqués, mode privé, etc.)
    if (requested === "punk" || requested === "sobre") {
      theme = requested;
    }
  }

  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.storageAvailable = storageAvailable;
})();
