export const VIDEO_CATEGORIES = [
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
  { id: "philosophy", label: "Philosophy" },
  { id: "growth", label: "Self-growth" }
];

function video(id, category, youtubeId, title, speaker, why) {
  return {
    id,
    category,
    youtubeId,
    title,
    speaker,
    why,
    watchUrl: `https://www.youtube.com/watch?v=${youtubeId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}`,
    thumbUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
  };
}

export const VIDEO_CATALOG = [
  video("nn", "ai", "aircAruvnKk", "But what is a neural network?", "3Blue1Brown", "A visual first lesson in how layered networks learn."),
  video("attn", "ai", "eMlx5fFNoYc", "Attention in transformers, step-by-step", "3Blue1Brown", "A careful walk through the attention mechanism behind modern models."),
  video("llm", "ai", "LPZh9BOjkQs", "Large Language Models explained briefly", "3Blue1Brown", "A short map of what a language model is actually doing."),
  video("micrograd", "ai", "VMj-3S1tku0", "The spelled-out intro to neural networks", "Andrej Karpathy", "Build a tiny autodiff engine and watch backprop happen."),
  video("karpathy-attn", "ai", "iDulhoQ2pro", "Attention Is All You Need", "Yannic Kilcher", "A paper walkthrough of the transformer architecture."),
  video("lex-dl", "ai", "O5xeyoRL95U", "Deep Learning Basics: Introduction and Overview", "Lex Fridman", "A lecture-style overview of modern deep learning."),

  video("econ-machine", "finance", "PHe0bXAIuk0", "How The Economic Machine Works", "Ray Dalio", "A 30-minute picture of credit, spending, and cycles."),
  video("stocks", "finance", "p7HKvqRI_Bo", "How does the stock market work?", "TED-Ed", "A short explainer of shares, prices, and markets."),
  video("crash-2008", "finance", "GPOv72Awo68", "The 2008 Financial Crisis", "CrashCourse", "A classroom account of the crisis and its plumbing."),
  video("econ-intro", "finance", "3ez10ADR_gM", "Intro to Economics", "CrashCourse", "The first Crash Course economics lesson."),
  video("dalio-principles", "finance", "B9XGUpQZY38", "Principles For Success", "Ray Dalio", "Dalio's compact talk on principles and decision rules."),
  video("buffett", "finance", "2a9Lx9J8uSs", "Warren Buffett Leadership Talk", "University of Georgia", "Buffett on temperament, reputation, and long-term thinking."),

  video("btc-3b1b", "crypto", "bBC-nXj3Ng4", "But how does bitcoin actually work?", "3Blue1Brown", "A visual explanation of hashes, signatures, and the ledger."),
  video("blockchain", "crypto", "SSo_EIwHSd4", "How does a blockchain work", "Simply Explained", "A plain animation of blocks, hashes, and consensus."),
  video("btc-hood", "crypto", "Lx9zgZCMqXE", "How Bitcoin Works Under the Hood", "CuriousInventor", "A technical tour of keys, transactions, and mining."),
  video("smart-contracts", "crypto", "ZE2HxTmxfrI", "Smart contracts - Simply Explained", "Simply Explained", "What a smart contract is, and why code can hold value."),

  video("sinek", "business", "qp0HIF3SfI4", "How Great Leaders Inspire Action", "Simon Sinek", "Start with why, then move to how and what."),
  video("jobs", "business", "UF8uR6Z6KLc", "Steve Jobs Stanford Commencement", "Stanford", "Stay hungry, stay foolish, and connect the dots backward."),
  video("naval", "business", "1-TZqOsVCNM", "How to Get Rich", "Naval", "A talk on specific knowledge, leverage, and ownership."),
  video("doerr", "business", "L4N1q4RNi9I", "Why the secret to success is setting the right goals", "John Doerr", "OKRs as a way to make ambition measurable."),
  video("sandberg", "business", "18uDutylDa4", "Why we have too few women leaders", "Sheryl Sandberg", "A talk on ambition, partnership, and sitting at the table."),

  video("math-map", "tech", "OmJ-4B-mS-Y", "The Map of Mathematics", "Domain of Science", "A single map of how mathematical fields connect."),
  video("rsa-edu", "tech", "zDZFcDGpL4U", "Changing Education Paradigms", "Ken Robinson / RSA", "An animated talk on schools, creativity, and industrial habits."),

  video("electricity", "science", "bHIhgxav9LY", "The Biggest Misconception About Electricity", "Veritasium", "Energy flow is stranger than the usual wire story."),
  video("immune", "science", "zQGOcOUBi6s", "The Immune System Explained", "Kurzgesagt", "How the body finds and fights a bacterial infection."),
  video("fermi", "science", "sNhhvQGsMEc", "The Fermi Paradox", "Kurzgesagt", "If the universe is old and large, where is everyone?"),
  video("crispr", "science", "2pp17E4E-O8", "Genome Editing with CRISPR-Cas9", "McGovern Institute", "A lab-made animation of CRISPR cutting DNA."),
  video("pale-dot", "science", "wupToqz1e2g", "Pale Blue Dot", "Carl Sagan", "Sagan's reading of Earth as a tiny point of light."),
  video("feynman", "science", "P1ww1IXRfTA", "Fun to Imagine with Richard Feynman", "Richard Feynman", "Feynman on atoms, fire, and seeing the world closely."),
  video("volcanoes", "science", "VNGUdObDoLk", "Volcanoes 101", "National Geographic", "A short documentary primer on how volcanoes work."),

  video("gilbert", "psychology", "4q1dgn_C0AU", "The surprising science of happiness", "Dan Gilbert", "Why predicted happiness and lived happiness diverge."),
  video("brene", "psychology", "iCvmsMzlF7o", "The Power of Vulnerability", "Brené Brown", "Shame, connection, and the courage to be seen."),
  video("cain", "psychology", "c0KYU2j0TM4", "The power of introverts", "Susan Cain", "A case for solitude and quieter strengths."),
  video("choice", "psychology", "VO6XEQIsCoM", "The paradox of choice", "Barry Schwartz", "More options can make decisions worse, not freer."),
  video("stroke", "psychology", "UyyjU8fzEYU", "My stroke of insight", "Jill Bolte Taylor", "A neuroanatomist describes her own stroke from the inside."),
  video("haidt", "psychology", "8SOQduoLgRw", "The moral roots of liberals and conservatives", "Jonathan Haidt", "Moral foundations that sit under political disagreement."),

  video("procrastinate", "productivity", "arj7oStGLkU", "Inside the Mind of a Master Procrastinator", "Tim Urban", "The instant-gratification monkey and the panic monster."),
  video("free-time", "productivity", "n3kNlFMXslo", "How to gain control of your free time", "Laura Vanderkam", "Time is more available than the busy story suggests."),
  video("practice", "productivity", "f2O6mQkFiiw", "How to practice effectively", "TED-Ed", "Deliberate practice beats repeating the same easy motion."),
  video("20-hours", "productivity", "5MgBikgcWnY", "The first 20 hours", "Josh Kaufman", "A method for getting usefully good at a new skill."),
  video("motivation", "productivity", "rrkrvAUbU9Y", "The puzzle of motivation", "Dan Pink", "Autonomy, mastery, and purpose beat carrots and sticks."),

  video("sleep", "health", "5MuIMqhT8DM", "Sleep Is Your Superpower", "Matt Walker", "Why sleep protects memory, mood, and health."),
  video("stress", "health", "RcGyVTAoXEU", "How to Make Stress Your Friend", "Kelly McGonigal", "The belief about stress changes the body's response."),
  video("mindful", "health", "3nwwKbM_vJc", "Mindfulness with Jon Kabat-Zinn", "Jon Kabat-Zinn", "A practical introduction to attention and presence."),

  video("agri", "history", "Yocja_N5s1I", "The Agricultural Revolution", "CrashCourse", "How farming changed food, cities, and power."),
  video("rosling", "history", "hVimVzgtD6w", "The best stats you've ever seen", "Hans Rosling", "200 years of world health and wealth in moving charts."),
  video("world-history", "history", "xuCn8ux2gbs", "history of the entire world, i guess", "bill wurtz", "A fast, strange tour through world history."),

  video("nihilism", "philosophy", "MBRqu0YOH14", "Optimistic Nihilism", "Kurzgesagt", "If nothing is assigned a meaning, you can choose one."),
  video("egg", "philosophy", "h6fcK_fRYaI", "The Egg", "Kurzgesagt", "A short story about identity and other lives."),
  video("harris", "philosophy", "Hj9oB4zpHww", "Science can answer moral questions", "Sam Harris", "A contested TED argument about well-being and morality."),
  video("single-story", "philosophy", "D9Ihs241zeg", "The Danger of a Single Story", "Chimamanda Ngozi Adichie", "One story about a people is never the whole story."),

  video("schools", "growth", "iG9CE55wbtY", "Do schools kill creativity?", "Ken Robinson", "The most watched TED talk on creativity and schooling."),
  video("grit", "growth", "H14bBuluwB8", "Grit: The Power of Passion and Perseverance", "Angela Duckworth", "Long effort can matter more than a single talent score."),
  video("dweck", "growth", "_X0mgOOSpLU", "The power of believing that you can improve", "Carol Dweck", "A growth mindset is a belief that ability can be trained."),
  video("good-life", "growth", "8KkKuTCFvzI", "What Makes a Good Life?", "Robert Waldinger", "The Harvard study's lesson: relationships predict well-being."),
  video("pausch", "growth", "ji5_MqicxSo", "The Last Lecture", "Randy Pausch", "Childhood dreams, brick walls, and how to spend time."),
  video("rowling", "growth", "wHGqp8lz36c", "The Fringe Benefits of Failure", "J.K. Rowling", "Harvard commencement on failure, imagination, and empathy."),
  video("speak", "growth", "eIho2S0ZahI", "How to Speak So That People Want to Listen", "Julian Treasure", "Vocal habits that make speech easier to hear."),
  video("body-lang", "growth", "Ks-_Mh1QhMc", "Your Body Language May Shape Who You Are", "Amy Cuddy", "A famous talk on posture, presence, and confidence.")
];

export function videoStats() {
  return {
    total: VIDEO_CATALOG.length,
    categories: VIDEO_CATEGORIES.map((category) => ({
      ...category,
      count: VIDEO_CATALOG.filter((row) => row.category === category.id).length
    }))
  };
}
