import type { Component } from 'vue';
import IconLogosConfluence from '~icons/logos/confluence';
import IconLogosGitlabIcon from '~icons/logos/gitlab-icon';
import IconLogosJetbrainsIcon from '~icons/logos/jetbrains-icon';
import IconLogosJira from '~icons/logos/jira';
import IconLogosNotionIcon from '~icons/logos/notion-icon';
import IconLogosObsidianIcon from '~icons/logos/obsidian-icon';
import IconLogosVisualStudioCode from '~icons/logos/visual-studio-code';
import IconSimpleAzureDevops from '~icons/simple-icons/azuredevops';
import IconSimpleGithub from '~icons/simple-icons/github';
import IconSimpleGoogleDocs from '~icons/simple-icons/googledocs';
import IconSimpleLinear from '~icons/simple-icons/linear';

export interface BrandLogo {
  readonly id: string;
  readonly name: string;
  readonly tag: string;
  readonly icon: Component;
  readonly color?: string;
}

/** The top 11 platforms share the homepage grid with the "Explore all" link. */
export const BRAND_LOGOS: readonly BrandLogo[] = [
  { id: 'github', name: 'GitHub', tag: 'Built-in · Markdown', icon: IconSimpleGithub },
  { id: 'gitlab', name: 'GitLab', tag: 'Built-in · Wikis', icon: IconLogosGitlabIcon },
  { id: 'vscode', name: 'VS Code', tag: 'Built-in · Preview', icon: IconLogosVisualStudioCode },
  { id: 'notion', name: 'Notion', tag: 'Built-in · Blocks', icon: IconLogosNotionIcon },
  { id: 'obsidian', name: 'Obsidian', tag: 'Built-in · Vaults', icon: IconLogosObsidianIcon },
  { id: 'linear', name: 'Linear', tag: 'Built-in · Docs', icon: IconSimpleLinear },
  {
    id: 'azuredevops',
    name: 'Azure DevOps',
    tag: 'Built-in · Wikis',
    icon: IconSimpleAzureDevops,
    color: '#0078D7',
  },
  { id: 'confluence', name: 'Confluence', tag: 'Plugin · Atlassian', icon: IconLogosConfluence },
  { id: 'jira', name: 'Jira', tag: 'Plugin · Atlassian', icon: IconLogosJira },
  { id: 'jetbrains', name: 'JetBrains', tag: 'Plugin · IDE', icon: IconLogosJetbrainsIcon },
  {
    id: 'googledocs',
    name: 'Google Docs',
    tag: 'Plugin · Add-on',
    icon: IconSimpleGoogleDocs,
    color: '#4285F4',
  },
];
