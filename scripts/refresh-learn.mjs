import { refreshLearnSnapshot } from "../src/services/learnRefresh.js";

const snapshot = await refreshLearnSnapshot();
console.log(JSON.stringify({
  ok: snapshot.ok,
  generatedAt: snapshot.generatedAt,
  books: snapshot.books?.books?.length || 0,
  articles: (snapshot.articles?.curated?.length || 0) + (snapshot.articles?.live?.length || 0),
  videos: snapshot.videos?.videos?.length || 0,
  droppedArticles: snapshot.articles?.dropped || [],
  skippedVideos: snapshot.videos?.skipped || []
}, null, 2));
