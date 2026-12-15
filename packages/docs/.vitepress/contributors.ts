import contributorUsernames from './contributor-names.json';

export const avatarPath = (username: string) => `/user-avatars/${username}.png`;

export const contributors = contributorUsernames.map((username) => ({
  username,
  avatar: avatarPath(username),
}));
