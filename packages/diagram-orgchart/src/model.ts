export interface OrgChartNode {
  readonly id: string;
  readonly ast: string;
  readonly label: string;
  readonly labelMarkdown?: true;
  readonly secondaryLabel?: string;
  readonly secondaryLabelMarkdown?: true;
  readonly kind: 'regular' | 'staff';
  readonly children: readonly OrgChartNode[];
  readonly staff: readonly OrgChartNode[];
}

export interface OrgChartModel {
  readonly root?: OrgChartNode;
  readonly nodes: readonly OrgChartNode[];
  readonly title?: string;
  readonly accTitle: string;
  readonly accDescr: string;
}
