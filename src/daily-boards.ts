// The Daily Chain pilot schedule: seven curated boards, one per day. Each keeps its own stable id
// (daily-YYYY-MM-DD), so saves, results and challenge links never move. Boards were picked from the
// generated library for a 2–4 minute solve with a decoy that fits one chain and fails at a crossing;
// those levels were then replaced in the library so the dailies don't repeat there.
// t = board shape (src/templates.ts), w = one word per shape node, b = the word bank.
export const DAILY_BOARDS: { n: number; date: string; id: string; from: string; t: string; w: string; b: string }[] = [
  {"n":1,"date":"2026-12-19","id":"daily-2026-12-19","from":"g1d4miuo","t":"spine","w":"PORT TWIN CITY STREET LIGHT DANCE FLASH PARTY","b":"STREET WALL CITY TEA DANCE BACK"},
  {"n":2,"date":"2026-12-20","id":"daily-2026-12-20","from":"g1lsvz5z","t":"block","w":"SKY HIGH ROAD STREET SIGN PARTY POST","b":"POUND BLOCK ROAD CALL HIGH STREET LIGHT SIGN"},
  {"n":3,"date":"2026-12-21","id":"daily-2026-12-21","from":"gy8vr92","t":"column","w":"BACK STAGE DOOR MAN CAVE FAIR WAY SIDE SHOW","b":"WATER OUT SIDE DOOR MAN WAY STAGE ROAD"},
  {"n":4,"date":"2026-12-22","id":"daily-2026-12-22","from":"g18i8fwi","t":"spine","w":"BACK JET PACK HORSE BOX SHOE GUM RACK","b":"HAT HORSE SHOE DROP PACK LIGHT"},
  {"n":5,"date":"2026-12-23","id":"daily-2026-12-23","from":"g22v5cx","t":"block","w":"WAR PAINT BRUSH GUN FIRE POINT PIT","b":"BALL BRUSH GREASE COAL PAINT WOOD FIRE GUN"},
  {"n":6,"date":"2026-12-24","id":"daily-2026-12-24","from":"g1h7u7c4","t":"block","w":"KING CRAB POT APPLE PIE SEED TIN","b":"PIE CAKE LEMON STICK POT APPLE GRASS CRAB"},
  {"n":7,"date":"2026-12-25","id":"daily-2026-12-25","from":"gjwwpm2","t":"block","w":"AIR POCKET BOOK MONEY BAG BELT LADY","b":"MAIL PAPER BROWN POCKET LUNCH BOOK MONEY BAG"},
];
