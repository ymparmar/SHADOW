export const COIN_LOGOS = {
  BTCUSDT: "https://assets.coingecko.com/coins/images/1/small/bitcoin.png",
  ETHUSDT: "https://assets.coingecko.com/coins/images/279/small/ethereum.png",
  SOLUSDT: "https://assets.coingecko.com/coins/images/4128/small/solana.png",
  BNBUSDT: "https://assets.coingecko.com/coins/images/825/small/bnb-icon2_2x.png",
  XRPUSDT: "https://assets.coingecko.com/coins/images/44/small/xrp-symbol-white-128.png",
  DOGEUSDT: "https://assets.coingecko.com/coins/images/5/small/dogecoin.png"
};

export function mediaImg(src, alt, className = "media-thumb") {
  if (!src) {
    return `<span class="media-fallback" aria-hidden="true"></span>`;
  }
  return `<img class="${className} blur-up" src="${src}" alt="${alt}" loading="lazy" decoding="async">`;
}

export function hydrateMedia(root = document) {
  root.querySelectorAll("img.blur-up").forEach((img) => {
    const done = () => img.classList.add("ready");
    if (img.complete && img.naturalWidth) done();
    else img.addEventListener("load", done, { once: true });
    img.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.className = "media-fallback";
      img.replaceWith(fallback);
    }, { once: true });
  });
}

export function emptyArt(kind = "learn") {
  return `<svg class="empty-art" viewBox="0 0 160 96" role="img" aria-label="${kind} empty state">
    <rect x="8" y="16" width="144" height="64" rx="16" fill="var(--surface-2)" stroke="var(--line)"/>
    <circle cx="48" cy="48" r="14" fill="var(--accent-soft)"/>
    <rect x="72" y="36" width="60" height="8" rx="4" fill="var(--line-strong)"/>
    <rect x="72" y="52" width="42" height="8" rx="4" fill="var(--line)"/>
  </svg>`;
}
