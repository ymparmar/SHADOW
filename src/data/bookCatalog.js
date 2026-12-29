export const BOOK_CATEGORIES = [
  { id: "ai", label: "AI / ML" },
  { id: "finance", label: "Finance" },
  { id: "crypto", label: "Crypto" },
  { id: "business", label: "Business" },
  { id: "growth", label: "Self-growth" },
  { id: "psychology", label: "Psychology" },
  { id: "productivity", label: "Productivity" },
  { id: "tech", label: "Tech" },
  { id: "history", label: "History" },
  { id: "science", label: "Science" },
  { id: "philosophy", label: "Philosophy" },
  { id: "biography", label: "Biography" },
  { id: "fiction", label: "Fiction" },
  { id: "health", label: "Health" },
  { id: "india", label: "Indian authors" }
];

function book(id, category, title, author, why, ideas, free = null) {
  return { id, category, title, author, why, ideas, free };
}

export const BOOK_CATALOG = [
  book("d2l", "ai", "Dive into Deep Learning", "Aston Zhang", "A free textbook that builds models from first principles.", ["Start from linear models before deep nets.", "Code and math stay tied together."], { kind: "d2l", license: "CC BY-SA 4.0", source: "https://github.com/d2l-ai/d2l-en" }),
  book("ai-russell", "ai", "Artificial Intelligence: A Modern Approach", "Stuart Russell", "The standard map of search, logic, learning, and agents.", ["Treat intelligence as rational action.", "Separate the problem from the algorithm."]),
  book("ai-goodfellow", "ai", "Deep Learning", "Ian Goodfellow", "A rigorous tour of the math behind modern neural nets.", ["Know the assumptions under each method.", "Optimization choices change what a model can learn."]),
  book("ai-chollet", "ai", "Deep Learning with Python", "Francois Chollet", "A practical path into neural networks with working examples.", ["Build intuition by training small models.", "Watch for overfitting before adding complexity."]),
  book("ai-mitchell", "ai", "Machine Learning", "Tom Mitchell", "A clear foundation for classic learning algorithms.", ["Define the task, the measure, and the experience.", "Bias in the learner shapes what it can discover."]),
  book("ai-bishop", "ai", "Pattern Recognition and Machine Learning", "Christopher Bishop", "A careful statistical view of recognition and learning.", ["Probability is the language of uncertainty.", "Models should say how sure they are."]),

  book("econ2e", "finance", "Principles of Economics 2e", "Steven Greenlaw", "An openly licensed economics textbook with free chapters.", ["Prices coordinate scarce choices.", "Incentives change behavior."], { kind: "openstax", license: "CC BY 4.0", source: "https://openstax.org/details/books/principles-economics-2e" }),
  book("wealth", "finance", "The Wealth of Nations", "Adam Smith", "A public-domain foundation for markets, labor, and trade.", ["Specialization raises output.", "Self-interest can serve others through exchange."], { kind: "gutenberg", gutenbergId: 3300, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/3300" }),
  book("fin-psych", "finance", "The Psychology of Money", "Morgan Housel", "Money choices are driven more by behavior than by formulas.", ["Staying wealthy is different from getting wealthy.", "Room for error matters more than perfect forecasts."]),
  book("fin-bogle", "finance", "The Little Book of Common Sense Investing", "John C. Bogle", "A plain case for low-cost, long-horizon investing.", ["Costs compound against you.", "Own the market instead of chasing it."]),
  book("fin-graham", "finance", "The Intelligent Investor", "Benjamin Graham", "A classic case for margin of safety and emotional discipline.", ["Price and value are not the same.", "Mr. Market is there to serve you, not instruct you."]),
  book("fin-kiyosaki", "finance", "Rich Dad Poor Dad", "Robert Kiyosaki", "A popular argument for assets, cash flow, and financial literacy.", ["Track what puts money in versus takes money out.", "Learn the language of money early."]),

  book("btc-paper", "crypto", "Bitcoin: A Peer-to-Peer Electronic Cash System", "Satoshi Nakamoto", "The original Bitcoin design note, included with the open Mastering Bitcoin edition.", ["A chain of proof can replace a trusted middleman.", "Incentives keep the ledger honest."], { kind: "bitcoin-paper", license: "Included with Mastering Bitcoin, CC BY-SA 4.0", source: "https://github.com/bitcoinbook/bitcoinbook" }),
  book("mastering-btc", "crypto", "Mastering Bitcoin", "Andreas Antonopoulos", "An open technical book on keys, transactions, and the Bitcoin network.", ["Keys control coins.", "Verify, do not trust a screenshot."], { kind: "mastering-bitcoin", license: "CC BY-SA 4.0", source: "https://github.com/bitcoinbook/bitcoinbook" }),
  book("crypto-antonopoulos", "crypto", "The Internet of Money", "Andreas Antonopoulos", "Talks that explain why open money networks matter.", ["Money is becoming a protocol.", "Open systems change who gets access."]),
  book("crypto-vigna", "crypto", "The Age of Cryptocurrency", "Paul Vigna", "A reported history of how Bitcoin left the fringe.", ["The technology and the culture grew together.", "Regulation follows adoption."]),
  book("crypto-lewis", "crypto", "Going Infinite", "Michael Lewis", "A narrative of crypto ambition and collapse.", ["Charisma is not a control system.", "Custody and incentives decide who holds risk."]),
  book("crypto-popper", "crypto", "Digital Gold", "Nathaniel Popper", "A reported account of Bitcoin's early believers and fights.", ["Early networks are social before they are technical.", "Belief and infrastructure grow unevenly."]),

  book("biz-hard", "business", "The Hard Thing About Hard Things", "Ben Horowitz", "A blunt look at decisions when there is no clean option.", ["Peacetime and wartime leadership differ.", "Tell the truth when the company is in trouble."]),
  book("biz-zero", "business", "Zero to One", "Peter Thiel", "A case for building something new instead of copying a market.", ["Competition can erase profits.", "A small monopoly starts with a focused niche."]),
  book("biz-lean", "business", "The Lean Startup", "Eric Ries", "A method for testing a business idea before scaling it.", ["Build, measure, learn.", "Vanity metrics hide whether the idea works."]),
  book("biz-good", "business", "Good to Great", "Jim Collins", "A study of companies that sustained exceptional results.", ["Disciplined people come before strategy.", "Face brutal facts without losing faith."]),
  book("biz-measure", "business", "Measure What Matters", "John Doerr", "A practical guide to objectives and key results.", ["Goals need measurable outcomes.", "Transparency makes priorities real."]),
  book("biz-innovator", "business", "The Innovator's Dilemma", "Clayton Christensen", "Why well-run companies miss disruptive change.", ["Good customers can pull a firm away from the next market.", "Small footholds can become the main market."]),

  book("meditations", "growth", "Meditations", "Marcus Aurelius", "A public-domain notebook on attention, duty, and self-command.", ["Control what is yours to control.", "Return to the present task."], { kind: "gutenberg", gutenbergId: 2680, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/2680" }),
  book("growth-atomic", "growth", "Atomic Habits", "James Clear", "A practical system for small habits that compound.", ["Make the good action obvious and easy.", "Identity follows repeated votes."]),
  book("growth-mindset", "growth", "Mindset", "Carol Dweck", "How beliefs about ability change effort and learning.", ["Ability can be developed.", "Praise the process, not a fixed trait."]),
  book("growth-power", "growth", "The Power of Habit", "Charles Duhigg", "How cue, routine, and reward lock behavior in place.", ["Change the routine, keep the cue.", "Keystone habits shift other habits."]),
  book("growth-subtle", "growth", "The Subtle Art of Not Giving a F*ck", "Mark Manson", "A blunt case for choosing which struggles are worth having.", ["Values decide what deserves attention.", "Avoiding pain can become its own pain."]),
  book("growth-7", "growth", "The 7 Habits of Highly Effective People", "Stephen Covey", "A character-based map of personal and interpersonal effectiveness.", ["Be proactive.", "Seek first to understand."]),

  book("psy-thinking", "psychology", "Thinking, Fast and Slow", "Daniel Kahneman", "A map of fast intuition and slow deliberate thought.", ["Fast thinking is useful and biased.", "Slow down when the stakes are high."]),
  book("psy-influence", "psychology", "Influence", "Robert Cialdini", "The common levers that move people to say yes.", ["Reciprocity and social proof are powerful.", "Notice the lever before you comply."]),
  book("psy-mans", "psychology", "Man's Search for Meaning", "Viktor Frankl", "A survivor's account of meaning under extreme suffering.", ["Meaning can outlast comfort.", "Choose the stance you take toward hardship."]),
  book("psy-flow", "psychology", "Flow", "Mihaly Csikszentmihalyi", "How deep engagement makes effort feel absorbing.", ["Clear goals and feedback sustain flow.", "Attention is a skill."]),
  book("psy-quiet", "psychology", "Quiet", "Susan Cain", "A case for the strengths of introverts.", ["Solitude can be productive.", "The loudest voice is not always the best idea."]),
  book("psy-body", "psychology", "The Body Keeps the Score", "Bessel van der Kolk", "How trauma lives in body and mind, and how recovery is approached.", ["Safety comes before insight.", "Healing often needs more than talk."]),

  book("prod-deep", "productivity", "Deep Work", "Cal Newport", "A case for focused work in a distracted world.", ["Attention is the scarce resource.", "Schedule depth instead of hoping for it."]),
  book("prod-gtd", "productivity", "Getting Things Done", "David Allen", "A system for capturing open loops and deciding next actions.", ["Write it down outside your head.", "A next action beats a vague project."]),
  book("prod-essential", "productivity", "Essentialism", "Greg McKeown", "A discipline of doing fewer things that matter.", ["If it is not a clear yes, it is a no.", "Tradeoffs are the point."]),
  book("prod-eat", "productivity", "Eat That Frog!", "Brian Tracy", "A short method for starting with the hardest useful task.", ["Do the avoided task first.", "Planning the night before protects the morning."]),
  book("prod-4hw", "productivity", "The 4-Hour Workweek", "Timothy Ferriss", "A provocation about designing work around life, not the reverse.", ["Effectiveness beats busyness.", "Eliminate before you optimize."]),
  book("prod-make", "productivity", "Make Time", "Jake Knapp", "Daily tactics for choosing a highlight and protecting attention.", ["Pick one highlight each day.", "Design defaults that reduce distraction."]),

  book("tech-clean", "tech", "Clean Code", "Robert C. Martin", "A craft book on readable, changeable software.", ["Names and small functions carry intent.", "Leave the code cleaner than you found it."]),
  book("tech-prag", "tech", "The Pragmatic Programmer", "Andrew Hunt", "Habits for developers who want to stay effective as tools change.", ["Care about the craft.", "Don't live with broken windows."]),
  book("tech-myth", "tech", "The Mythical Man-Month", "Frederick Brooks", "Classic lessons on software teams and schedule pressure.", ["Adding people to a late project can make it later.", "Conceptual integrity matters."]),
  book("tech-design", "tech", "Designing Data-Intensive Applications", "Martin Kleppmann", "A clear guide to storage, replication, and distributed systems.", ["Reliability is a design choice.", "Know the tradeoff behind each data system."]),
  book("tech-algo", "tech", "Grokking Algorithms", "Aditya Bhargava", "An illustrated introduction to core algorithms.", ["Match the algorithm to the shape of the data.", "Big-O is about growth, not a stopwatch."]),
  book("tech-refactor", "tech", "Refactoring", "Martin Fowler", "A catalog of small behavior-preserving code changes.", ["Improve structure without changing behavior.", "Tests make refactoring safe."]),

  book("hist-sapiens", "history", "Sapiens", "Yuval Noah Harari", "A wide narrative of how shared stories shaped human history.", ["Shared myths coordinate large groups.", "Progress has costs as well as gains."]),
  book("hist-guns", "history", "Guns, Germs, and Steel", "Jared Diamond", "An argument about geography and the roots of unequal power.", ["Environment shaped which societies expanded.", "Ask why history diverged, not who was destined."]),
  book("hist-silk", "history", "The Silk Roads", "Peter Frankopan", "A history that recenters Asia in world exchange.", ["Trade routes moved ideas with goods.", "Maps hide whose story is being told."]),
  book("hist-wright", "history", "A Short History of Nearly Everything", "Bill Bryson", "A readable tour through scientific discovery.", ["Curiosity compounds across centuries.", "What we know was hard won."]),
  book("hist-india", "history", "India After Gandhi", "Ramachandra Guha", "A history of independent India's politics and conflicts.", ["Democracy survived repeated stress.", "Institutions matter as much as leaders."]),
  book("hist-freedom", "history", "The Discovery of India", "Jawaharlal Nehru", "A sweeping reflection on Indian history and identity. Preview and borrow only unless a licensed edition is confirmed.", ["A nation is also an argument with its past.", "History should include ordinary lives."]),

  book("sci-origin", "science", "On the Origin of Species", "Charles Darwin", "The public-domain case for evolution by natural selection.", ["Variation plus selection changes populations.", "Evidence beats a fixed story of design."], { kind: "gutenberg", gutenbergId: 1228, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/1228" }),
  book("sci-brief", "science", "A Brief History of Time", "Stephen Hawking", "A popular account of cosmology, black holes, and time.", ["Ask what the universe is doing, not only what we wish.", "Models must face observation."]),
  book("sci-cosmos", "science", "Cosmos", "Carl Sagan", "A poetic tour of science and our place in the universe.", ["Wonder and evidence can travel together.", "We are part of the cosmos we study."]),
  book("sci-selfish", "science", "The Selfish Gene", "Richard Dawkins", "A gene-centered view of evolution and behavior.", ["Selection acts through replicators.", "Cooperation can serve gene survival."]),
  book("sci-emperor", "science", "The Emperor of All Maladies", "Siddhartha Mukherjee", "A biography of cancer and the fight to understand it.", ["Disease has a history.", "Progress comes from stubborn measurement."]),
  book("sci-silent", "science", "Silent Spring", "Rachel Carson", "The book that pushed environmental harm into public view.", ["Chemicals move through living systems.", "Convenience can hide long damage."]),

  book("prince", "philosophy", "The Prince", "Niccolo Machiavelli", "A public-domain handbook on power and political survival.", ["Study power as it is practiced.", "Reputation and force both shape rule."], { kind: "gutenberg", gutenbergId: 1232, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/1232" }),
  book("phil-republic", "philosophy", "The Republic", "Plato", "A dialogue on justice, education, and the ideal city.", ["Ask what justice is, not only who wins.", "Education shapes the city."]),
  book("phil-beyond", "philosophy", "Beyond Good and Evil", "Friedrich Nietzsche", "A public-domain attack on inherited moral certainties.", ["Question the values you inherited.", "Perspectives compete."], { kind: "gutenberg", gutenbergId: 4363, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/4363" }),
  book("phil-justice", "philosophy", "Justice", "Michael Sandel", "A tour of moral dilemmas and the theories behind them.", ["Hard cases reveal hidden principles.", "Markets and morals are not the same question."]),
  book("phil-letters", "philosophy", "Letters from a Stoic", "Seneca", "Practical letters on time, anger, and a steady mind.", ["Time is the resource you waste most casually.", "Prepare for loss before it arrives."]),
  book("phil-sophie", "philosophy", "Sophie's World", "Jostein Gaarder", "A novel that walks through the history of philosophy.", ["Big questions can start in ordinary life.", "Each era answers differently."]),

  book("franklin", "biography", "The Autobiography of Benjamin Franklin", "Benjamin Franklin", "A public-domain account of craft, thrift, and self-making.", ["Track habits in writing.", "Useful work beats display."], { kind: "gutenberg", gutenbergId: 20203, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/20203" }),
  book("bio-jobs", "biography", "Steve Jobs", "Walter Isaacson", "A reported life of a founder obsessed with products.", ["Taste and intensity shaped the work.", "The same traits that built the company also wounded people."]),
  book("bio-shoe", "biography", "Shoe Dog", "Phil Knight", "A founder's memoir of building Nike through near-failure.", ["Stay in the game through ugly years.", "A company is a long argument with doubt."]),
  book("bio-long", "biography", "Long Walk to Freedom", "Nelson Mandela", "Mandela's account of resistance, prison, and reconciliation.", ["Discipline can outlast a prison.", "Freedom without reconciliation stays unfinished."]),
  book("bio-wings", "biography", "Wings of Fire", "A. P. J. Abdul Kalam", "An Indian scientist's memoir of curiosity and public work.", ["Teachers can redirect a life.", "Ambition can serve a country."]),
  book("bio-becoming", "biography", "Becoming", "Michelle Obama", "A memoir of identity, work, and public life.", ["Tell your own story before others fix it.", "Service and ambition can coexist."]),

  book("pride", "fiction", "Pride and Prejudice", "Jane Austen", "A public-domain novel of manners, misjudgment, and change.", ["First impressions can be proud mistakes.", "Attention reveals character."], { kind: "gutenberg", gutenbergId: 1342, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/1342" }),
  book("fic-1984", "fiction", "Nineteen Eighty-Four", "George Orwell", "A novel of surveillance, language, and power.", ["Control the record and you control memory.", "Private thought becomes a political act."]),
  book("fic-mock", "fiction", "To Kill a Mockingbird", "Harper Lee", "A novel of childhood, law, and moral courage.", ["Empathy starts by seeing another life.", "Courage can be quiet."]),
  book("fic-gatsby", "fiction", "The Great Gatsby", "F. Scott Fitzgerald", "A public-domain novel of longing, class, and illusion.", ["Reinvention has a cost.", "The dream can outrun the person."], { kind: "gutenberg", gutenbergId: 64317, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/64317" }),
  book("fic-franken", "fiction", "Frankenstein", "Mary Shelley", "A public-domain novel about creation and responsibility.", ["Making something does not end the duty to it.", "Isolation can turn injury into revenge."], { kind: "gutenberg", gutenbergId: 84, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/84" }),
  book("fic-godan", "fiction", "Godaan", "Munshi Premchand", "A landmark Hindi novel of rural debt and dignity. Full text is not included unless a licensed edition is confirmed.", ["Debt can swallow a life's work.", "Dignity survives even when comfort does not."]),

  book("health-why", "health", "Why We Sleep", "Matthew Walker", "A case for sleep as a foundation of health and judgment.", ["Sleep loss taxes memory and mood.", "Protect sleep like training."]),
  book("health-glucose", "health", "Glucose Revolution", "Jessie Inchauspe", "A popular guide to steadier energy through food order.", ["The order you eat food can change the spike.", "Small meal habits compound."]),
  book("health-spark", "health", "Spark", "John Ratey", "How exercise supports the brain, mood, and attention.", ["Movement is brain care.", "Consistency beats heroic sessions."]),
  book("health-breath", "health", "Breath", "James Nestor", "An investigation of how breathing habits affect health.", ["How you breathe changes how you feel.", "Nasal breathing is a trainable default."]),
  book("health-outlive", "health", "Outlive", "Peter Attia", "A longevity framework built around exercise, metabolic health, and prevention.", ["Train for the decades ahead.", "Prevention beats late rescue."]),
  book("health-atom", "health", "The Obesity Code", "Jason Fung", "An argument about insulin, fasting, and weight regulation.", ["Hormones matter as much as calories.", "Look at the pattern, not one meal."]),

  book("gitanjali", "india", "Gitanjali", "Rabindranath Tagore", "Tagore's public-domain song offerings, in English translation.", ["Devotion can be quiet and exact.", "Freedom includes the inner life."], { kind: "gutenberg", gutenbergId: 7164, license: "Public domain in the US", source: "https://www.gutenberg.org/ebooks/7164" }),
  book("in-godaan", "india", "The White Tiger", "Aravind Adiga", "A sharp novel of class, ambition, and modern India.", ["Ambition can curdle into ruthlessness.", "The view from below changes the story."]),
  book("in-palace", "india", "The Palace of Illusions", "Chitra Banerjee Divakaruni", "A retelling of the Mahabharata from Draupadi's view.", ["Epic stories change when the silenced speak.", "Duty and desire collide."]),
  book("in-namesake", "india", "The Namesake", "Jhumpa Lahiri", "A novel of migration, names, and belonging.", ["A name can carry two homes.", "Children inherit unfinished journeys."]),
  book("in-god", "india", "The God of Small Things", "Arundhati Roy", "A novel of family, caste, and forbidden love in Kerala.", ["Small choices can be politically huge.", "Memory rearranges a childhood."]),
  book("in-argument", "india", "An Era of Darkness", "Shashi Tharoor", "An argument about the economic record of British rule in India.", ["Look at who paid for empire.", "History is also an accounting."])
].filter((item) => item.free?.gutenbergId !== 0);

export function catalogStats() {
  const categories = BOOK_CATEGORIES.map((category) => ({
    ...category,
    count: BOOK_CATALOG.filter((book) => book.category === category.id).length
  }));
  return {
    total: BOOK_CATALOG.length,
    free: BOOK_CATALOG.filter((book) => book.free).length,
    categories
  };
}
