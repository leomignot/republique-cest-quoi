(() => {
  const KEY = "repu-theme";
  const params = new URLSearchParams(window.location.search);
  const requested = params.get("theme");
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(
    window.location.hostname,
  );

  let theme = isLocal ? "punk" : "sobre";

  try {
    if (requested === "punk" || requested === "sobre") {
      localStorage.setItem(KEY, requested);
      theme = requested;
    } else {
      const stored = localStorage.getItem(KEY);
      if (stored === "punk" || stored === "sobre") theme = stored;
    }
  } catch {
    if (requested === "punk" || requested === "sobre") theme = requested;
  }

  document.documentElement.dataset.theme = theme;
})();
