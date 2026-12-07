// data/teams.js — the two original clubs in Harbor Cup. No real club, player or
// league names anywhere: these squads, kits and numbers are invented for this game.

export const TEAMS = [
  {
    id: 'home',
    name: 'Harbor Rovers',
    short: 'HAR',
    kit: '#2563eb', // royal blue shirts
    trim: '#ffffff',
    shorts: '#1e3a8a',
    keeperKit: '#eab308', // amber keeper
    keeperTrim: '#1f2937',
    players: [
      { name: 'O. Fenwick', number: 1, role: 'GK' },
      { name: 'T. Aldous', number: 4, role: 'DF' },
      { name: 'R. Calloway', number: 5, role: 'DF' },
      { name: 'M. Bramble', number: 8, role: 'MF' },
      { name: 'J. Kestrel', number: 9, role: 'FW' },
    ],
  },
  {
    id: 'away',
    name: 'Milltown Athletic',
    short: 'MIL',
    kit: '#dc2626', // brick red shirts
    trim: '#ffffff',
    shorts: '#7f1d1d',
    keeperKit: '#16a34a', // green keeper
    keeperTrim: '#ffffff',
    players: [
      { name: 'S. Wren', number: 1, role: 'GK' },
      { name: 'D. Marlowe', number: 2, role: 'DF' },
      { name: 'K. Ashford', number: 3, role: 'DF' },
      { name: 'P. Gulliver', number: 7, role: 'MF' },
      { name: 'E. Thacker', number: 10, role: 'FW' },
    ],
  },
];

// Formation slots as fractions of the pitch, attacking to the right.
// 5-a-side: keeper, two defenders, one midfielder, one forward.
export const FORMATION_SLOTS = [
  { role: 'GK', fx: 0.045, fy: 0.5 },
  { role: 'DF', fx: 0.24, fy: 0.26 },
  { role: 'DF', fx: 0.24, fy: 0.74 },
  { role: 'MF', fx: 0.48, fy: 0.5 },
  { role: 'FW', fx: 0.7, fy: 0.5 },
];
