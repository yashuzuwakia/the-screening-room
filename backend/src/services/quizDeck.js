import { randomInt } from "node:crypto";

// Each entry supplies a title, first release year, sole director and original spoiler-free clue.
const india = [
  ["3 Idiots",2009,"Rajkumar Hirani","Two friends revisit their engineering college days while looking for an elusive classmate."],
  ["Lagaan",2001,"Ashutosh Gowariker","A village bets its tax burden on a cricket match against British officers."],
  ["Swades",2004,"Ashutosh Gowariker","A NASA engineer returns to India to find the woman who raised him."],
  ["Dangal",2016,"Nitesh Tiwari","A former wrestler coaches his daughters on a dirt wrestling pitch in Haryana."],
  ["RRR",2022,"S. S. Rajamouli","A rescue under a burning railway bridge brings two men with secret missions together."],
  ["Gully Boy",2019,"Zoya Akhtar","An aspiring rapper in Dharavi finds a voice in Mumbai’s underground hip-hop scene."],
  ["Andhadhun",2018,"Sriram Raghavan","A piano performance in a former film star’s apartment turns into a dangerous test of sight."],
  ["The Lunchbox",2013,"Ritesh Batra","A delivery mix-up starts a correspondence between a homemaker and a man nearing retirement."],
  ["Kahaani",2012,"Sujoy Ghosh","A woman searches Kolkata for her missing husband during Durga Puja."],
  ["Piku",2015,"Shoojit Sircar","An architect, her father and a cab company owner drive from Delhi to Kolkata."],
  ["Kantara",2022,"Rishab Shetty","A buffalo racer clashes with a forest officer in a coastal Karnataka village."],
  ["Drishyam",2013,"Jeethu Joseph","A cinema-loving cable operator in Kerala must protect his family during a police investigation."],
];
const world = [
  ["Arrival",2016,"Denis Villeneuve","A linguist studies circular writing inside an alien vessel hovering over Montana."],
  ["Spirited Away",2001,"Hayao Miyazaki","A girl takes a job in a bathhouse for spirits after her parents become pigs."],
  ["Get Out",2017,"Jordan Peele","A photographer’s weekend with his girlfriend’s family takes a sinister turn over a cup of tea."],
  ["Interstellar",2014,"Christopher Nolan","A former pilot leaves his farm to travel through a wormhole near Saturn."],
  ["Parasite",2019,"Bong Joon Ho","An English tutoring job opens the door of a wealthy household to a family living in a semi-basement."],
  ["The Truman Show",1998,"Peter Weir","An insurance salesman starts questioning his island town when a studio light falls from the sky."],
  ["Ratatouille",2007,"Brad Bird","A gifted rat guides a kitchen worker by tugging on his hair."],
  ["The Grand Budapest Hotel",2014,"Wes Anderson","A concierge and his lobby boy get tangled up in a dispute over a valuable painting."],
  ["La La Land",2016,"Damien Chazelle","A jazz pianist and an aspiring actor chase their dreams across Los Angeles."],
  ["Jaws",1975,"Steven Spielberg","A police chief, a marine biologist and a fisherman sail out to protect a beach town."],
  ["Barbie",2023,"Greta Gerwig","A sudden case of flat feet sends a doll on a journey to the human world."],
  ["Knives Out",2019,"Rian Johnson","A detective questions a crime novelist’s family after a birthday gathering at a mansion."],
];

// Select without replacement and never mutate shared data between players.
function sample(pool, size) {
  const copy = [...new Set(pool)];
  return Array.from({ length: size }, () => copy.splice(randomInt(copy.length), 1)[0]);
}

// Rotate away from the previous five subjects. India rounds mix all three formats.
export function deal(theme, previous = []) {
  const pool = theme === "india" ? india : [...india, ...world];
  const recent = new Set(previous.map(item => item.title));
  const fresh = pool.filter(([title]) => !recent.has(title));
  return sample(fresh.length >= 5 ? fresh : pool, 5).map(([title, year, director, clue], index) => {
    const kind = theme === "india" ? ["plot","director","year","director","plot"][index] : theme;
    const [prompt, answer, choices] = {
      plot: [clue, title, pool.map(film => film[0])],
      director: ["Who directed “" + title + "” (" + year + ")?", director, pool.map(film => film[2])],
      year: ["When was “" + title + "” first released?", String(year),
        [-5,-3,-2,-1,1,2,3].map(offset => year + offset).filter(y => y <= new Date().getUTCFullYear()).map(String)],
    }[kind];
    // Pick three different wrong answers, then mix in the solution so its position changes.
    const options = sample([answer, ...sample(choices.filter(value => value !== answer), 3)], 4);
    return { title, kind, prompt, options, correct: options.indexOf(answer), fact: title + " · " + year + " · Directed by " + director };
  });
}

// Only send solutions for questions already answered. For a plot clue, even sending the movie title early would give away the answer.
export function present({ game, questions, answers, best }) {
  const review = answers.map((choice, i) => ({ ...questions[i], choice }));
  const next = questions[answers.length];
  return { game, best, review, score: review.filter(item => item.choice === item.correct).length,
    next: next ? { kind: next.kind, prompt: next.prompt, options: next.options } : null };
}
