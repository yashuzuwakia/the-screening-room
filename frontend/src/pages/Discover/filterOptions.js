import { GENRES } from "../../constants/genres";
import { PLATFORMS } from "../../constants/platforms";

const languages = new Intl.DisplayNames(["en"], { type: "language" });
const year = new Date().getFullYear();
export const fields = {
  language: ["Original language", "hi ta te ml kn mr bn pa gu en es fr de it ja ko zh pt ar tr ru th id sv da fa nl pl".split(" ")
    .map(code => [code, languages.of(code)]).sort((a,b) => a[1].localeCompare(b[1]))],
  platform: ["Streaming service", [...PLATFORMS.filter(p => p.providerIds.length).map(p => [p.id,p.name]),
    ["hotstar","JioHotstar"],["zee5","ZEE5"],["sonyliv","SonyLIV"]]],
  genre: ["Genre", GENRES.map(g => [String(g.id),g.name])],
  year: ["Release year", Array.from({length: year - 1887}, (_,i) => [String(year-i),String(year-i)])],
  runtime: ["Runtime", [["short","Under 90 min"],["standard","90–119 min"],["long","120–149 min"],["epic","150+ min"]]],
  rating: ["Minimum TMDB rating", ["5","6","7","8","9"].map(score => [score,score + "+ / 10"])],
};

// Ignore outdated or unknown URL values. Genre tabs already define their own genre.
export function readFilters(params, category) {
  return Object.fromEntries(Object.entries(fields).flatMap(([key,[, options]]) => {
    const value = params.get(key);
    return (key !== "genre" || !category) && options.some(([id]) => id === value) ? [[key,value]] : [];
  }));
}
