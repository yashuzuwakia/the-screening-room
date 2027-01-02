// Count each concept once so repeated mentions cannot overwhelm other clues.
const families = [
  ["india","indian"], ["spy","spies","espionage","undercover","intelligence"],
  ["astronaut","astronauts","cosmonaut"], ["spacecraft","spaceship","starship"],
  ["amnesia","memory","memories"], ["tattoo","tattoos","tattooed"],
  ["photo","photos","photograph","photographs","pictures"],
  ["kidnap","kidnaps","kidnapped","abducted","abduction"],
  ["murder","murdered","killer","killed","murderer"],
  ["robbery","heist","robbers"], ["jail","prison","inmate"],
  ["stranded","marooned"], ["survive","survives","survival"],
  ["alien","aliens","extraterrestrial"], ["robot","robots","android"],
  ["loop","repeating","relives","repeats"], ["dream","dreams","dreaming"],
  ["haunted","haunting","ghost","ghosts"], ["zombie","zombies","undead"],
];
const synonyms = new Map(families.flatMap(group=>group.map(word=>[word,group])));
const stop = new Set(("the and for with movie movies film films about where other very great purpose serving country realistic "+
  "this that from who when what which into his her their they them there was were are has had have does some its but can "+
  "looking want like find searching watch remember please suggest recommend something should would could trying think").split(" "));
// Split text into comparable search tokens.
const words = text => text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? [];
// Extract meaningful words from a plot description.
export function clues(query) {
  return new Set(words(query).filter(w=>!stop.has(w)));
}
// Group related clues so alternate wording can match.
export function concepts(query) {
  const groups = new Map();
  for (const word of clues(query)) {
    const group = synonyms.get(word) ?? [word];
    groups.set(group[0],group);
  }
  return [...groups.values()].slice(0,32);
}

const exclusions = { horror:27, comedy:35, romance:10749, romantic:10749, animation:16, animated:16, musical:10402, documentaries:99, documentary:99 };
// Send only the strongest matches to the model to keep the request small.
export function shortlist(query, movies) {
  const banned = [...query.toLowerCase().matchAll(/\b(?:no|without|avoid|excluding|not|except)\s+(?:any\s+)?(\w+)/g)]
    .map(match=>exclusions[match[1]]).filter(Boolean);
  const groups = concepts(query);
  // Measure how much of the requested evidence a candidate covers.
  const coverage = text => {
    const tokens = new Set(words(text));
    return groups.filter(group=>group.some(word=>tokens.has(word))).length;
  };
  return movies.filter(m=>!banned.some(id=>m.genres?.includes(id))).map((movie,index)=>{
    const hits = coverage(movie.title+" "+movie.overview);
    const extra = coverage(movie.context ?? "");
    const evidence = (hits + 0.2*Math.max(0,extra-hits))/Math.max(1,groups.length);
    const score = (movie.direct ? 2 : 0) + 1/(1+index/24) + 0.85*evidence;
    return { movie, score };
  }).sort((a,b)=>b.score-a.score).slice(0,40).map(entry=>entry.movie);
}
