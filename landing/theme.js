// Applies the saved theme before the first paint. Without a choice, tokens.css follows the system.
try {
  const theme = localStorage.getItem('kibo-theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.cqTheme = theme;
} catch {
  // storage unavailable
}
