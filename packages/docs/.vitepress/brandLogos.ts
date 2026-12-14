import type { Component } from 'vue';
import IconLogosMonoGithubIcon from '~icons/logos-mono/github-icon';
import IconLogosGitlabIcon from '~icons/logos/gitlab-icon';
import IconLogosVisualStudioCode from '~icons/logos/visual-studio-code';
import IconLogosNotionIcon from '~icons/logos/notion-icon';
import IconLogosObsidianIcon from '~icons/logos/obsidian-icon';
import IconLogosMonoLinearIcon from '~icons/logos-mono/linear-icon';
import IconBrandAzureDevops from '~icons/brand/azure-devops';
import IconLogosConfluence from '~icons/logos/confluence';
import IconLogosJetbrainsIcon from '~icons/logos/jetbrains-icon';
import IconBrandGoogleDocs from '~icons/brand/google-docs';
import IconLogosDocusaurus from '~icons/logos/docusaurus';

export interface BrandLogo {
  readonly id: string;
  readonly name: string;
  readonly tag: string;
  readonly icon: Component;
}

/**
 * Top 11 platforms across Git hosts, IDEs, wikis, office docs, and doc
 * frameworks — explicitly labeled Built-in vs Plugin.
 */
export const BRAND_LOGOS: readonly BrandLogo[] = [
  { id: 'github', name: 'GitHub', tag: 'Built-in · Markdown', icon: IconLogosMonoGithubIcon },
  { id: 'gitlab', name: 'GitLab', tag: 'Built-in · Wikis', icon: IconLogosGitlabIcon },
  { id: 'vscode', name: 'VS Code', tag: 'Built-in · Preview', icon: IconLogosVisualStudioCode },
  { id: 'notion', name: 'Notion', tag: 'Built-in · Blocks', icon: IconLogosNotionIcon },
  { id: 'obsidian', name: 'Obsidian', tag: 'Built-in · Vaults', icon: IconLogosObsidianIcon },
  { id: 'linear', name: 'Linear', tag: 'Built-in · Docs', icon: IconLogosMonoLinearIcon },
  { id: 'azuredevops', name: 'Azure DevOps', tag: 'Built-in · Wikis', icon: IconBrandAzureDevops },
  { id: 'confluence', name: 'Confluence', tag: 'Plugin · Atlassian', icon: IconLogosConfluence },
  { id: 'jetbrains', name: 'JetBrains', tag: 'Plugin · IDE', icon: IconLogosJetbrainsIcon },
  { id: 'googledocs', name: 'Google Docs', tag: 'Plugin · Add-on', icon: IconBrandGoogleDocs },
  { id: 'docusaurus', name: 'Docusaurus', tag: 'Plugin · Theme', icon: IconLogosDocusaurus },
];
