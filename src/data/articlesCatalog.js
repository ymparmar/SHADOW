export const ARTICLE_CATEGORIES = [
  { id: "ai", label: "AI / ML" },
  { id: "finance", label: "Finance" },
  { id: "crypto", label: "Crypto" },
  { id: "business", label: "Business" },
  { id: "tech", label: "Tech" },
  { id: "science", label: "Science" },
  { id: "psychology", label: "Psychology" },
  { id: "productivity", label: "Productivity" },
  { id: "health", label: "Health" },
  { id: "history", label: "History" },
  { id: "philosophy", label: "Philosophy" }
];

function article(id, category, title, author, source, url, minutes, why, access = "link") {
  return { id, category, title, author, source, url, minutes, why, access };
}

export const ARTICLE_CATALOG = [
  article("attn", "ai", "Attention Is All You Need", "Vaswani et al.", "arXiv", "https://arxiv.org/abs/1706.03762", 35, "The transformer paper that made modern language models practical. Open the original PDF on arXiv."),
  article("pg-great", "productivity", "How to Do Great Work", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/greatwork.html", 40, "A long essay on choosing ambitious work and staying with it. SHADOW links to the original page."),
  article("pg-love", "productivity", "How to Do What You Love", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/love.html", 18, "A classic on work that feels like play without pretending every job can be a hobby."),
  article("pg-maker", "productivity", "Maker's Schedule, Manager's Schedule", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/makersschedule.html", 8, "Why a single meeting can wreck a maker's afternoon, and how calendars should respect deep work."),
  article("pg-scale", "business", "Do Things that Don't Scale", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/ds.html", 16, "Early startups win by doing unscalable work for the first users, then earning the right to grow."),
  article("pg-start", "business", "How to Start a Startup", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/start.html", 20, "A plain checklist: a good idea, people who can build it, and users who want it."),
  article("pg-ideas", "business", "Startup Ideas", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/startupideas.html", 18, "Good startup ideas often look like toys. The essay asks what people already do badly."),
  article("pg-wealth", "finance", "How to Make Wealth", "Paul Graham", "paulgraham.com", "http://www.paulgraham.com/wealth.html", 22, "Wealth is created, not a fixed pie. The essay separates making value from taking a slice."),
  article("joel-rewrite", "tech", "Things You Should Never Do, Part I", "Joel Spolsky", "Joel on Software", "https://www.joelonsoftware.com/2000/04/06/things-you-should-never-do-part-i/", 12, "A famous warning against throwing away working code just because the rewrite looks cleaner."),
  article("names", "tech", "Falsehoods Programmers Believe About Names", "Patrick McKenzie", "kalzumeus.com", "https://www.kalzumeus.com/2010/06/17/falsehoods-programmers-believe-about-names/", 10, "A short list of assumptions that break real names in software. Useful far beyond forms."),
  article("btc-paper", "crypto", "Bitcoin: A Peer-to-Peer Electronic Cash System", "Satoshi Nakamoto", "bitcoin.org", "https://bitcoin.org/bitcoin.pdf", 25, "The original Bitcoin design note. Open the PDF; SHADOW does not paste a rewritten copy."),
  article("wait-musk", "business", "The Cook and the Chef: Musk's Secret Sauce", "Tim Urban", "Wait But Why", "https://waitbutwhy.com/2015/11/the-cook-and-the-chef-musks-secret-sauce.html", 28, "A long-read on reasoning from first principles instead of copying the last recipe."),
  article("fs-models", "psychology", "Mental Models: The Best Way to Make Intelligent Decisions", "Farnam Street", "fs.blog", "https://fs.blog/mental-models/", 14, "A practical map of thinking tools. Open the original essay for the full list."),
  article("econ-open", "finance", "Principles of Economics 2e", "OpenStax", "OpenStax", "https://openstax.org/details/books/principles-economics-2e", 20, "An openly licensed economics textbook. SHADOW can also open licensed chapters in the book reader.", "open"),
  article("gutenberg-pride", "history", "Pride and Prejudice", "Jane Austen", "Project Gutenberg", "https://www.gutenberg.org/ebooks/1342", 30, "A public-domain novel. The full text is also available in the SHADOW book reader.", "open")
];

export function articleStats() {
  return {
    total: ARTICLE_CATALOG.length,
    categories: ARTICLE_CATEGORIES.map((category) => ({
      ...category,
      count: ARTICLE_CATALOG.filter((row) => row.category === category.id).length
    }))
  };
}
