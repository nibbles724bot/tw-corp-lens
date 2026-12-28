// 在畫面出現前套用上次選的深淺色，避免閃一下。預設淺色。
try { if (localStorage.getItem('theme') === 'dark') document.documentElement.dataset.theme = 'dark'; } catch { /* 無痕模式 */ }
