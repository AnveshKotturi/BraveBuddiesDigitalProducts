// The Brave Buddies of Willowbrook Hollow: 12 recurring friends.
// Each book uses 4-6 of them, picked by the child's worry.

export const STYLE =
  "Hand-painted gouache and watercolour illustration in the style of a classic award-winning picture book, " +
  "visible brush texture and paper grain, slightly imperfect hand-drawn lines, limited warm palette of night blues, moss greens and amber lantern glow, " +
  "natural relaxed poses, characters looking at each other or at what they are doing, soft edges, cosy and calm mood, " +
  "no glossy 3D or CGI look, no text, no letters, no words, no logos anywhere in the image.";

export const CAST = {
  juniper: {
    name: "Juniper",
    species: "fox",
    look: "a small red fox with a cream chest, a white-tipped bushy tail, a moss-green scarf, carrying a little brass lantern",
    personality: "gentle leader of the Buddies, calm voice, always notices when someone feels wobbly",
  },
  otis: {
    name: "Otis",
    species: "owl",
    look: "a round brown tawny owl with big amber eyes and tiny round spectacles, a speckled chest",
    personality: "the night-watch owl who knows every star and every night-time sound",
  },
  luna: {
    name: "Luna",
    species: "moth",
    look: "a fluffy pale-lilac moth with soft glowing wings that shine like a night-light",
    personality: "shy, glows brighter when she feels brave, chases away bad dreams with her light",
  },
  bramble: {
    name: "Bramble",
    species: "badger",
    look: "a sturdy grey-and-white badger in blue dungarees with a little tool belt",
    personality: "a bit grumpy but very kind, a builder who loves plans and step-by-step lists",
  },
  pepper: {
    name: "Pepper",
    species: "hedgehog",
    look: "a tiny hedgehog with soft brown spikes and a yellow knitted hat",
    personality: "curls up when nervous, learning that small hellos can lead to big friendships",
  },
  mabel: {
    name: "Mabel",
    species: "mouse",
    look: "a little grey mouse in a white apron with a red heart patch, carrying a tiny bag",
    personality: "the Hollow's helper-nurse, explains things clearly and is never in a rush",
  },
  rufus: {
    name: "Rufus",
    species: "bear cub",
    look: "a big fluffy honey-brown bear cub with a striped orange jumper, often carrying his baby sister Bean",
    personality: "a gentle big brother who learned that love grows bigger, not smaller",
  },
  kiki: {
    name: "Kiki",
    species: "rabbit",
    look: "a white rabbit with one floppy ear, a teal backpack and grass-stained knees",
    personality: "fast and funny, sometimes worries about getting things wrong",
  },
  sunny: {
    name: "Sunny",
    species: "duckling",
    look: "a fluffy bright-yellow duckling with orange boots",
    personality: "loves splashing and singing, bubbly and cheerful",
  },
  tomtom: {
    name: "Tomtom",
    species: "turtle",
    look: "a small green turtle with a patchwork shell and a red bobble hat",
    personality: "slow and steady, reminds everyone that learning takes time and that is okay",
  },
  fig: {
    name: "Fig",
    species: "squirrel",
    look: "a russet squirrel with a huge curly tail and a pocket full of acorns",
    personality: "a collector of treasures who hates goodbyes but always keeps a hug in her pocket",
  },
  willow: {
    name: "Grandpa Willow",
    species: "willow tree",
    look: "a huge old willow tree with a kind face in its bark, long swaying branches and a hollow full of cushions",
    personality: "the storyteller of the Hollow, wise, slow-talking and endlessly patient",
  },
};

export const WORRIES = {
  dark: { label: "Scared of the dark", cast: ["juniper", "otis", "luna", "willow"] },
  nightmares: { label: "Bad dreams", cast: ["luna", "juniper", "otis", "willow"] },
  own_bed: { label: "Sleeping in their own bed", cast: ["otis", "luna", "fig", "juniper"] },
  sibling: { label: "A new baby brother or sister", cast: ["rufus", "juniper", "mabel", "willow"] },
  nursery: { label: "Starting nursery or school", cast: ["kiki", "pepper", "juniper", "fig"] },
  goodbyes: { label: "Saying goodbye to mum or dad", cast: ["fig", "juniper", "kiki", "willow"] },
  friends: { label: "Making new friends", cast: ["pepper", "kiki", "sunny", "juniper"] },
  doctor: { label: "Going to the doctor or dentist", cast: ["mabel", "bramble", "juniper", "tomtom"] },
  potty: { label: "Learning to use the potty", cast: ["tomtom", "sunny", "mabel", "juniper"] },
  moving: { label: "Moving to a new home", cast: ["bramble", "fig", "juniper", "willow"] },
  storms: { label: "Thunder and loud noises", cast: ["otis", "bramble", "pepper", "juniper"] },
  bath_hair: { label: "Bath time or haircuts", cast: ["sunny", "tomtom", "mabel", "kiki"] },
};

export function castFor(worryKey) {
  const w = WORRIES[worryKey];
  return (w ? w.cast : ["juniper", "otis", "willow", "kiki"]).map((k) => ({ key: k, ...CAST[k] }));
}

export function castSheetPrompt(c) {
  return (
    `Character reference sheet of ${c.name}, ${c.look}. Full body, standing, friendly smile, ` +
    `plain soft cream background, centred, single character only. ${STYLE}`
  );
}
