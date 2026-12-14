/* eslint-disable @cspell/spellchecker */
export interface TeamMember {
  github: string;
  name: string;
  // Last verified GitHub activity (Pacific date), for builds with incomplete history.
  lastActive: string;
  sponsor?: string;
  links?: { label: string; icon: string; url: string }[];
}

export const teamMembers: TeamMember[] = [
  {
    github: 'knsv',
    lastActive: '2026-12-11',
    name: 'Knut Sveidqvist',
    sponsor: 'https://github.com/sponsors/knsv',
    links: [{ label: 'Twitter', icon: 'mdi-twitter', url: 'https://twitter.com/knutsveidqvist' }],
  },
  {
    github: 'sidharthv96',
    lastActive: '2026-12-11',
    name: 'Sidharth Vinod',
    sponsor: 'https://github.com/sponsors/sidharthv96',
    links: [
      { label: 'Mastodon', icon: 'mdi-mastodon', url: 'https://techhub.social/@sidv' },
      { label: 'Twitter', icon: 'mdi-twitter', url: 'https://twitter.com/sidv42' },
      { label: 'Website', icon: 'mdi-web', url: 'https://sidharth.dev' },
      { label: 'LinkedIn', icon: 'mdi-linkedin', url: 'https://www.linkedin.com/in/sidharth-vinod' },
    ],
  },
  {
    github: 'aloisklink',
    lastActive: '2026-11-16',
    name: 'Alois Klink',
    links: [
      { label: 'Website', icon: 'mdi-web', url: 'https://aloisklink.com' },
      { label: 'LinkedIn', icon: 'mdi-linkedin', url: 'https://www.linkedin.com/in/aloisklink' },
    ],
  },
  { github: 'ashishjain0512', lastActive: '2026-12-11', name: 'Ashish Jain' },
  { github: 'pbrolin47', lastActive: '2026-12-11', name: 'Per Brolin' },
  { github: 'filipsajdak', lastActive: '2026-12-01', name: 'Filip Sajdak' },
  { github: 'dav1tj', lastActive: '2026-12-10', name: 'Davit Jangavadze' },
  { github: 'huynhicode', lastActive: '2025-09-15', name: 'Steph Huynh' },
  { github: 'thisisnacho', lastActive: '2025-06-20', name: 'Nacho Orlandoni' },
  { github: 'jgreywolf', lastActive: '2025-10-27', name: 'Justin Greywolf' },
  { github: 'NeilCuzon', lastActive: '2022-05-01', name: 'Neil Cuzon' },
  { github: 'tylerlong', lastActive: '2018-12-17', name: 'Tyler Liu' },
  {
    github: 'mmorel-35',
    lastActive: '2024-08-25',
    name: 'Matthieu Morel',
    links: [
      { label: 'LinkedIn', icon: 'mdi-linkedin', url: 'https://www.linkedin.com/in/matthieumorel35' },
    ],
  },
  { github: 'Yash-Singh1', lastActive: '2024-07-17', name: 'Yash Singh' },
  {
    github: 'GDFaber',
    lastActive: '2021-03-26',
    name: 'Marc Faber',
    links: [{ label: 'LinkedIn', icon: 'mdi-linkedin', url: 'https://www.linkedin.com/in/marc-faber' }],
  },
  { github: 'MindaugasLaganeckas', lastActive: '2022-05-17', name: 'Mindaugas Laganeckas' },
  { github: 'Yokozuna59', lastActive: '2024-02-29', name: 'Reda Al Sulais' },
  { github: 'nirname', lastActive: '2024-06-20', name: 'Nikolay Rozhkov' },
];
